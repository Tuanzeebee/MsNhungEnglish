from worker.draft import Crop, build_draft
from worker.parse import Box, Group, Line, ParsedQuestion


def q(n, prompt, options, conf=95.0):
    line = Line(text=f"{n}. {prompt}", conf=conf, x=100, y=100, w=500, h=30, page=0)
    return ParsedQuestion(number=n, prompt=prompt, options=options, min_conf=conf, lines=[line])


def groups():
    return [
        Group(part=1, first=1, last=1, header="", passage_lines=[], questions=[q(1, "", [])]),
        Group(part=5, first=101, last=101, header="", passage_lines=[], questions=[q(101, "She ___ to work.", ["go", "goes", "going", "gone"])]),
    ]


PHOTO = {1: [Crop(url="https://cdn.example.com/p1.jpg", page_key="imports/b/pages/0.jpg", box=Box(0, 10, 10, 200, 150), kind="photo")]}


def test_build_draft_validates_shape():
    draft, flags = build_draft(
        test_no=3, book_title="[Dữ liệu mẫu] ETS", groups=groups(), answers={1: "C", 101: "B"}, media=PHOTO,
        transcripts={1: "W-Am\n(A) ..."}, audio_url="https://cdn.example.com/t3.mp3", missing=[], answer_flags=[],
        page_keys={0: "imports/b/pages/0.jpg"},
    )
    exam = draft["exam"]
    assert exam["title"] == "[Dữ liệu mẫu] ETS – Test 3"
    assert (exam["skill"], exam["minutes"], exam["visibility"], exam["level"]) == ("TOEIC", 120, "members", "Trung cấp")
    p1 = exam["sections"][0]
    assert p1["part"] == 1 and p1["image_urls"] == ["https://cdn.example.com/p1.jpg"] and p1["transcript"].startswith("W-Am")
    assert p1["questions"][0]["prompt"] == ""
    assert [o["content"] for o in p1["questions"][0]["options"]] == ["A", "B", "C", "D"]
    assert [o["is_correct"] for o in p1["questions"][0]["options"]] == [False, False, True, False]
    assert sum(o["is_correct"] for o in exam["sections"][1]["questions"][0]["options"]) == 1
    assert {f["kind"] for f in flags} == {"missing_question"} and len(flags) == 198
    assert {"section": 0, "question": None, "image": 0, "kind": "photo", "page_key": "imports/b/pages/0.jpg", "box": [10, 10, 200, 150]} in draft["sources"]
    assert any(s["kind"] == "question" and s["section"] == 1 and s["question"] == 0 and s["number"] == 101 for s in draft["sources"])
    assert draft["pages"] == ["imports/b/pages/0.jpg"]  # every page, so a missing photo can be cut from any


def test_build_draft_flags_missing_photo_and_more():
    gs = groups()
    gs[1].questions[0] = q(101, "She ___ to work.", ["go", "goes", "going"], conf=50)
    _, flags = build_draft(
        test_no=3, book_title="B", groups=gs, answers={1: "C", 101: "B"}, media={}, transcripts={}, audio_url=None,
        missing=["Thiếu file audio (.mp3)."], answer_flags=[{"number": 101, "kind": "answer_mismatch", "message": "x"}],
        page_keys={},
    )
    by = {(f["path"], f["kind"]) for f in flags}
    assert ("sections[0]", "missing_photo") in by
    assert ("sections[1].questions[0]", "option_count") in by
    assert ("sections[1].questions[0]", "low_conf") in by
    assert ("sections[1].questions[0]", "answer_mismatch") in by
    assert ("", "missing_file") in by


def test_build_draft_survives_extra_options():
    gs = groups()
    gs[1].questions[0] = q(101, "x", ["a", "b", "c", "d", "e"])
    draft, flags = build_draft(3, "B", gs, {101: "D"}, {}, {}, None, [], [], {})
    assert [o["is_correct"] for o in draft["exam"]["sections"][1]["questions"][0]["options"]] == [False, False, False, True, False]
    assert any(f["kind"] == "option_count" for f in flags)


def test_build_draft_flags_guessed_number():
    q = ParsedQuestion(number=101, prompt="The ------- is ready.", options=["a", "b", "c", "d"], min_conf=95, lines=[], guessed=True)
    g = Group(part=5, first=101, last=101, header="", passage_lines=[], questions=[q])
    _, flags = build_draft(3, "[Dữ liệu mẫu]", [g], {101: "A"}, {}, {}, None, [], [], {})
    assert any(f["path"] == "sections[0].questions[0]" and f["kind"] == "low_conf" and "đoán" in f["message"] for f in flags)


def test_build_draft_flags_an_empty_option_slot():
    gs = groups()
    gs[1].questions[0] = q(101, "She ___ to work.", ["", "goes", "going", "gone"])
    draft, flags = build_draft(3, "B", gs, {101: "B"}, {}, {}, None, [], [], {})
    assert [o["is_correct"] for o in draft["exam"]["sections"][1]["questions"][0]["options"]] == [False, True, False, False]
    assert any(f["kind"] == "option_count" and "3 lựa chọn" in f["message"] for f in flags)
