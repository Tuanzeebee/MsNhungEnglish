from worker import bookmap


def page(role, test_no=None, tests=None, index=0):
    return {"index": index, "role": role, "test_no": test_no, "tests": tests or [], "rotation": 0}


def numbers(pages):
    return [p["test_no"] for p in pages]


def test_assign_tests_follows_dividers():
    pages = [page("skip"), page("divider", 1), page("questions", 15), page("questions"), page("divider", 2), page("transcript")]
    assert numbers(bookmap.assign_tests(pages, 0)) == [None, 1, 1, 1, 2, 2]


def test_assign_tests_before_first_divider_uses_page_number():
    pages = [page("questions", 4), page("questions"), page("divider", 5), page("questions", 9)]
    assert numbers(bookmap.assign_tests(pages, 0)) == [4, None, 5, 5]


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

    def call(self, kind, parts, schema, version=1):
        assert kind == "map"
        self.batches.append(sum(1 for p in parts if "inline_data" in p))
        return self.replies.pop(0)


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
