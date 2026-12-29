from worker.assemble import Group, Image, Question
from worker.draft import build_draft
from worker.reader import Box


def q(n, prompt, options, unclear=False, page_key="imports/b/pages/0.jpg"):
    return Question(n, prompt, options, unclear, page_key, Box(0, 100, 100, 500, 30) if page_key else None)


def groups(photo=True):
    images = [Image("imports/b/pages/0.jpg", Box(0, 10, 10, 200, 150), "photo", url="https://cdn.example.com/p1.jpg")] if photo else []
    return [
        Group(part=1, first=1, last=1, questions=[q(1, "", [], page_key=None)], passage=None, images=images),
        Group(part=5, first=101, last=101, questions=[q(101, "She ___ to work.", ["go", "goes", "going", "gone"])], passage=None, images=[]),
    ]


def build(gs, answers, **kw):
    args = dict(test_no=3, book_title="[Dữ liệu mẫu] ETS", groups=gs, answers=answers, transcripts={}, audio_url=None,
                missing=[], answer_flags=[], pages=["imports/b/pages/0.jpg"])
    return build_draft(**{**args, **kw})


def test_build_draft_validates_shape():
    draft, flags = build(groups(), {1: "C", 101: "B"}, transcripts={1: "W-Am\n(A) ..."}, audio_url="https://cdn.example.com/t3.mp3")
    exam = draft["exam"]
    assert exam["title"] == "[Dữ liệu mẫu] ETS – Test 3"
    assert (exam["skill"], exam["minutes"], exam["visibility"], exam["level"]) == ("TOEIC", 120, "members", "Trung cấp")
    p1 = exam["sections"][0]
    assert p1["part"] == 1 and p1["image_urls"] == ["https://cdn.example.com/p1.jpg"] and p1["transcript"].startswith("W-Am")
    assert p1["questions"][0]["prompt"] == ""
    assert [o["content"] for o in p1["questions"][0]["options"]] == ["A", "B", "C", "D"]
    assert [o["is_correct"] for o in p1["questions"][0]["options"]] == [False, False, True, False]
    assert sum(o["is_correct"] for o in exam["sections"][1]["questions"][0]["options"]) == 1
    assert [s["questions"][0]["number"] for s in exam["sections"]] == [1, 101]
    assert {f["kind"] for f in flags} == {"missing_question"} and len(flags) == 198
    assert {"section": 0, "question": None, "image": 0, "kind": "photo", "page_key": "imports/b/pages/0.jpg", "box": [10, 10, 200, 150]} in draft["sources"]
    assert {"section": 1, "question": 0, "image": None, "kind": "question", "page_key": "imports/b/pages/0.jpg",
            "box": [100, 100, 500, 30], "number": 101} in draft["sources"]
    assert not any(s["kind"] == "question" and s["section"] == 0 for s in draft["sources"])  # no box: no source
    assert draft["pages"] == ["imports/b/pages/0.jpg"]


def test_build_draft_flags_missing_photo_and_more():
    gs = groups(photo=False)
    gs[1].questions[0] = q(101, "She ___ to work.", ["go", "goes", "going"], unclear=True)
    _, flags = build(gs, {1: "C", 101: "B"}, missing=["Thiếu file audio (.mp3)."],
                     answer_flags=[{"number": 101, "kind": "answer_mismatch", "message": "x"}])
    by = {(f["path"], f["kind"]): f["message"] for f in flags}
    assert ("sections[0]", "missing_photo") in by
    assert ("sections[1].questions[0]", "option_count") in by
    assert by[("sections[1].questions[0]", "low_conf")] == "Câu 101: chữ chưa rõ, cô xem lại với ảnh gốc."
    assert ("sections[1].questions[0]", "answer_mismatch") in by
    assert ("", "missing_file") in by


def test_build_draft_flags_a_graphic_question_without_picture():
    g = Group(part=3, first=62, last=62, questions=[q(62, "Look at the graphic. When?", ["a", "b", "c", "d"])], passage=None, images=[])
    _, flags = build([g], {62: "A"})
    assert any(f["path"] == "sections[0]" and f["kind"] == "missing_photo" for f in flags)


def test_build_draft_passage_only_for_reading():
    g = Group(part=7, first=147, last=147, questions=[q(147, "Why?", ["a", "b", "c", "d"])], passage="Dear staff,",
              images=[Image("k", Box(0, 1, 1, 9, 9), "passage", url="https://cdn.example.com/c.jpg")])
    draft, _ = build([g], {147: "A"})
    assert draft["exam"]["sections"][0]["passage"] == "Dear staff,"
    assert draft["sources"][0]["kind"] == "passage"


def test_build_draft_survives_extra_options():
    gs = groups()
    gs[1].questions[0] = q(101, "x", ["a", "b", "c", "d", "e"])
    draft, flags = build(gs, {101: "D"})
    assert [o["is_correct"] for o in draft["exam"]["sections"][1]["questions"][0]["options"]] == [False, False, False, True, False]
    assert any(f["kind"] == "option_count" for f in flags)


def test_build_draft_flags_an_empty_option_slot():
    gs = groups()
    gs[1].questions[0] = q(101, "She ___ to work.", ["", "goes", "going", "gone"])
    draft, flags = build(gs, {101: "B"})
    assert [o["is_correct"] for o in draft["exam"]["sections"][1]["questions"][0]["options"]] == [False, True, False, False]
    assert any(f["kind"] == "option_count" and "3 lựa chọn" in f["message"] for f in flags)


# --- a teacher's own exam ---

def own(numbers):
    return [Group(part=None, first=n, last=n, questions=[q(n, f"Q{n}", ["a", "b", "c", "d"])], passage=None, images=[])
            for n in numbers]


def test_custom_draft_exam_fields():
    draft, flags = build(own([1, 2, 4]), {1: "A", 2: "B", 4: "C"}, half="custom", book_title="[Dữ liệu mẫu] Đề tự soạn")
    exam = draft["exam"]
    assert exam["title"] == "[Dữ liệu mẫu] Đề tự soạn"
    assert (exam["skill"], exam["level"], exam["minutes"], exam["visibility"]) == ("Grammar", "Cơ bản", 10, "members")
    assert exam["audio_url"] is None
    assert all(s.get("part") is None and s["transcript"] == "" for s in exam["sections"])
    assert [s["questions"][0]["number"] for s in exam["sections"]] == [1, 2, 4]
    assert [f["message"] for f in flags] == ["Không tách được câu 3."]


def test_custom_draft_minutes_follow_the_count():
    draft, _ = build(own(range(1, 31)), {}, half="custom")
    assert draft["exam"]["minutes"] == 30
    draft, _ = build(own(range(1, 401)), {}, half="custom")
    assert draft["exam"]["minutes"] == 200  # questions past 200 are left out (and flagged)


def test_custom_draft_over_200_questions():
    _, flags = build(own([1, 2, 201]), {1: "A", 2: "A", 201: "A"}, half="custom")
    over = [f for f in flags if f["message"] == "Đề quá 200 câu, cô tách thành hai đề."]
    assert len(over) == 1 and over[0]["path"] == ""
    # the server takes numbers 1-200 only: the rest is left out, and 3-200 are not "missing"
    assert [x["number"] for s in _["exam"]["sections"] for x in s["questions"]] == [1, 2]
    assert [f["message"] for f in flags] == ["Đề quá 200 câu, cô tách thành hai đề."]


def test_custom_draft_has_no_toeic_flags():
    gs = own([1]) + [Group(part=None, first=2, last=3, questions=[q(2, "Look at the graphic", ["a", "b", "c", "d"]), q(3, "x", ["a", "b", "c", "d"])],
                           passage="text", images=[])]
    _, flags = build(gs, {1: "A", 2: "B", 3: "C"}, half="custom")
    assert flags == []
