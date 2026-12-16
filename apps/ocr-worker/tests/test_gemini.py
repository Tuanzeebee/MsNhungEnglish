from datetime import datetime, timezone

import pytest

from worker import gemini, llm


def q(prompt, options, correct=0):
    return {"prompt": prompt, "explanation": "", "options": [{"content": c, "is_correct": i == correct} for i, c in enumerate(options)]}


def test_diff_note():
    old = q("Train delays ate common in winter.", ["often", "rarely"])
    new = q("Train delays are common in winter.", ["often", "rarely"])
    assert gemini.diff_note(old, new) == "Gemini đã sửa: ate → are"
    assert gemini.diff_note(old, old) is None
    assert gemini.diff_note(old, q(old["prompt"], ["often", "rarely"], correct=1)) == "Gemini đã sửa: đáp án A → B"


class Fake:
    """llm.Client stand-in: call(kind, parts, schema) -> reply(parts, schema)."""

    def __init__(self, reply):
        self.reply = reply

    def call(self, kind, parts, schema, version=1, check=None):
        return self.reply(parts, schema)


def test_quota_stops_the_fix_instead_of_noting_it():
    draft, flags = draft_with_flagged_question()

    def out_of_quota(parts, schema):
        raise llm.QuotaExhausted(datetime.now(timezone.utc))

    with pytest.raises(llm.QuotaExhausted):
        gemini.run_fix(draft, flags, [], crop=lambda key, box: b"jpg", client=Fake(out_of_quota))
    assert len(flags) == 1


def draft_with_flagged_question():
    draft = {
        "exam": {"sections": [{"part": 5, "questions": [q("She ___ to work.", ["go", "goes", "gone", "going"], 1)]}]},
        "sources": [{"section": 0, "question": 0, "image": None, "kind": "question", "page_key": "imports/p.jpg", "box": [0, 0, 9, 9]}],
    }
    flags = [{"path": "sections[0].questions[0]", "kind": "low_conf", "message": "Câu 101: chữ OCR chưa rõ, cô xem lại với ảnh gốc."}]
    return draft, flags


def test_fix_keeps_flag_on_error():
    draft, flags = draft_with_flagged_question()
    notes = []

    def broken(parts, schema):
        raise RuntimeError("quota")

    gemini.run_fix(draft, flags, notes, crop=lambda key, box: b"jpg", client=Fake(broken))
    assert len(flags) == 1
    assert notes == [{"path": "sections[0].questions[0]", "text": "Gemini chưa kiểm tra được"}]


def fix_with(reply, flags=None):
    draft, default = draft_with_flagged_question()
    flags = default if flags is None else flags
    notes = []
    gemini.run_fix(draft, flags, notes, crop=lambda key, box: b"jpg", client=Fake(lambda parts, schema: reply))
    return draft["exam"]["sections"][0]["questions"][0], flags, notes


def test_fix_clears_the_ocr_flag_when_gemini_confirms():
    question, flags, notes = fix_with({"prompt": "She ___ to work.", "options": ["go", "goes", "gone", "going"], "answer": "B"})
    assert flags == []
    assert notes[0]["text"] == "Gemini đã kiểm tra: không thấy lỗi"


def test_fix_applies_a_text_change_but_keeps_the_flag_for_the_teacher():
    question, flags, notes = fix_with({"prompt": "She ___ to work every day.", "options": ["go", "goes", "gone", "going"], "answer": "B"})
    assert question["prompt"] == "She ___ to work every day."
    assert len(flags) == 1
    assert notes[0]["text"].startswith("Gemini đã sửa:")


def test_fix_never_changes_the_answer_or_clears_answer_flags():
    answer_flags = [
        {"path": "sections[0].questions[0]", "kind": "answer_mismatch", "message": "Câu 101: bảng đáp án ghi B, lời giải ghi C."},
        {"path": "sections[0].questions[0]", "kind": "low_conf", "message": "Đáp án chỉ có 1 nguồn"},
        {"path": "sections[0].questions[0]", "kind": "low_conf", "message": "Câu 101: số câu trên đề đọc không rõ, máy đoán là câu 101. Cô kiểm tra số câu và đáp án."},
    ]
    question, flags, notes = fix_with({"prompt": "She ___ to work.", "options": ["go", "goes", "gone", "going"], "answer": "C"}, list(answer_flags))
    assert [o["is_correct"] for o in question["options"]] == [False, True, False, False]
    assert flags == answer_flags
    assert "Gemini nghĩ đáp án là C" in notes[0]["text"]


def test_fix_rejects_a_reply_with_the_wrong_number_of_options():
    question, flags, notes = fix_with({"prompt": "She ___ to work.", "options": ["go", "goes", "gone"], "answer": "B"})
    assert len(question["options"]) == 4
    assert len(flags) == 1
    assert notes == [{"path": "sections[0].questions[0]", "text": "Gemini chưa kiểm tra được"}]


def test_translate_writes_explanations():
    draft, _ = draft_with_flagged_question()
    notes = []
    gemini.run_translate(draft, notes, client=Fake(lambda parts, schema: {"explanations": ["Chủ ngữ số ít (she) nên dùng goes."]}))
    assert draft["exam"]["sections"][0]["questions"][0]["explanation"] == "Chủ ngữ số ít (she) nên dùng goes."
    assert notes == [{"path": "sections[0]", "text": "Đã dịch bằng Gemini — cần duyệt"}]
