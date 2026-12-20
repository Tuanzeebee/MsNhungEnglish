from worker import bookmap


def page(role, test_no=None, tests=None, index=0):
    return {"index": index, "role": role, "test_no": test_no, "tests": tests or [], "rotation": 0}


def numbers(pages):
    return [p["test_no"] for p in pages]


def test_assign_tests_follows_dividers():
    pages = [page("skip"), page("divider", 1), page("questions", 15), page("questions"), page("divider", 2), page("transcript")]
    assert numbers(bookmap.assign_tests(pages, 0)) == [None, 1, 1, 1, 2, 2]


def test_assign_tests_before_first_divider_uses_page_number():
    # a single-test PDF outside a Test folder has no divider: the printed number is all there is
    pages = [page("questions", 4), page("questions"), page("transcript", 4)]
    assert numbers(bookmap.assign_tests(pages, 0)) == [4, None, 4]


def test_assign_tests_folder_wins():
    pages = [page("divider", 2), page("questions", 7), page("skip"), page("answer_key", tests=[1, 2])]
    out = bookmap.assign_tests(pages, 3)
    assert numbers(out) == [3, 3, None, None]
    assert out[3]["tests"] == [1, 2]


def test_assign_tests_key_in_test_folder_without_numbers_belongs_to_it():
    out = bookmap.assign_tests([page("answer_key")], 6)
    assert out[0]["tests"] == [6]


def test_assign_tests_does_not_change_its_input():
    pages = [page("divider", 1), page("questions")]
    bookmap.assign_tests(pages, 0)
    assert pages[1]["test_no"] is None


class FakeClient:
    def __init__(self, replies):
        self.replies, self.batches = replies, []

    def call(self, kind, parts, schema, version=1, check=None):
        assert kind == "map"
        self.batches.append(sum(1 for p in parts if p.get("type") == "input_image"))
        reply = self.replies.pop(0)
        check(reply)
        return reply


def test_map_pages_batches_and_fills_gaps():
    replies = [
        {"pages": [{"page": k, "role": "questions", "test_no": 1, "rotation": 0} for k in range(1, 21)]},
        {"pages": [{"page": k, "role": "questions", "rotation": 90} for k in range(1, 21) if k != 5]
         + [{"page": 7, "role": "nonsense"}]},
        {"pages": [{"page": k, "role": "answer_key", "tests": [1, 2], "rotation": 45} for k in range(1, 6)]},
    ]
    client = FakeClient(replies)
    out = bookmap.map_pages([b"jpg"] * 45, client)
    assert client.batches == [20, 20, 5]
    assert [p["index"] for p in out] == list(range(45))
    assert out[0]["test_no"] == 1 and out[0]["role"] == "questions"
    assert out[24]["role"] == "skip"  # batch 2, page 5 missing
    assert out[26]["role"] == "questions" and out[26]["rotation"] == 90  # bad duplicate ignored
    assert out[40]["tests"] == [1, 2] and out[40]["rotation"] == 0  # 45 is not a right angle


def test_tests_of():
    files = [
        {"kind": "audio", "test_no": 3},
        {"kind": "doc", "test_no": 0, "pages": [page("questions", 1), page("transcript", 2), page("answer_key", tests=[7])]},
        {"kind": "doc", "test_no": 5, "pages": []},
    ]
    assert bookmap.tests_of(files) == {1, 2, 3, 5}


def test_map_pages_skips_a_batch_the_model_cannot_answer():
    replies = [{"pages": [{"page": 1, "role": "divider", "test_no": 1}]}, {"oops": True}]
    notes = []
    out = bookmap.map_pages([b"jpg"] * 25, FakeClient(replies), notes)
    assert out[0]["role"] == "divider" and all(p["role"] == "skip" for p in out[20:])
    assert notes == ["AI không xem được trang 21–25; các trang này bị bỏ qua."]


def test_assign_tests_unread_divider_follows_the_previous_one():
    pages = [page("divider", 1), page("questions"), page("divider"), page("questions")]
    assert numbers(bookmap.assign_tests(pages, 0)) == [1, 1, 2, 2]


def test_assign_tests_notes_a_divider_it_cannot_number():
    notes = []
    pages = [page("divider", index=4), page("questions", index=5), page("divider", 2, index=6), page("questions", index=7)]
    assert numbers(bookmap.assign_tests(pages, 0, notes)) == [None, None, 2, 2]
    assert notes == ["Trang 5 mở đầu một Test nhưng không đọc được số Test; các trang sau nó tới Test kế tiếp bị bỏ qua."]


def test_assign_tests_ignores_a_stray_number_before_the_first_divider():
    # a directions page the model tagged "TEST 15" must not create a Test 15
    pages = [page("questions", 15), page("questions", 1), page("divider", 1), page("questions")]
    assert numbers(bookmap.assign_tests(pages, 0)) == [None, 1, 1, 1]


def loose(path, *pages, test_no=0):
    return {"path": path, "kind": "doc", "test_no": test_no, "pages": list(pages)}


MP3 = {"path": "nghe.mp3", "kind": "audio", "test_no": 0}


def test_settle_puts_loose_files_of_one_test_together():
    files = [loose("de.pdf", page("questions", 5), page("questions"), page("questions", 5), page("questions", 15)),  # 15: misread
             loose("dap an.pdf", page("answer_key")), MP3]
    out, notes = bookmap.settle(files)
    assert numbers(out[0]["pages"]) == [5] * 4 and out[1]["pages"][0]["tests"] == [5]
    assert [f["test_no"] for f in out] == [5, 5, 5] and notes == []
    assert bookmap.tests_of(out) == {5}


def test_settle_numbers_a_test_without_a_number():
    assert bookmap.settle([loose("de.pdf", page("questions")), MP3])[0][1]["test_no"] == 1
    out, _ = bookmap.settle([loose("de.pdf", page("questions")), loose("key.pdf", page("answer_key", tests=[7]))])
    assert numbers(out[0]["pages"]) == [7]  # the key names it


def test_settle_never_guesses_which_key_belongs_to_an_unnumbered_test():
    out, notes = bookmap.settle([loose("de.pdf", page("questions")), loose("key.pdf", page("answer_key", tests=[1, 2]))])
    assert out[1]["pages"][0]["tests"] == [] and "số Test" in notes[0]


def test_settle_keeps_a_file_with_several_tests_apart():
    pages = [page("divider", 1), page("questions", 1), page("divider", 2), page("questions", 2)]
    out, notes = bookmap.settle([loose("ca sach.pdf", *pages), MP3])
    assert bookmap.tests_of(out) == {1, 2}
    assert len(out) == 1 and "nghe.mp3" in notes[0]  # whose audio is it? the teacher is told


def test_settle_custom():
    files = [loose("de.pdf", page("questions"), page("questions", 3)), loose("dap an.pdf", page("answer_key"))]
    out, notes = bookmap.settle_custom(files)
    assert notes == [] and [f["test_no"] for f in out] == [1, 1]
    assert numbers(out[0]["pages"]) == [1, 1] and out[1]["pages"][0]["tests"] == [1]
    assert bookmap.tests_of(out) == {1}
