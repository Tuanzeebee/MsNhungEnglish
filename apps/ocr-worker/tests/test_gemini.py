import json

import httpx
import pytest

from worker import gemini


def q(prompt, options, correct=0):
    return {"prompt": prompt, "explanation": "", "options": [{"content": c, "is_correct": i == correct} for i, c in enumerate(options)]}


def test_diff_note():
    old = q("Train delays ate common in winter.", ["often", "rarely"])
    new = q("Train delays are common in winter.", ["often", "rarely"])
    assert gemini.diff_note(old, new) == "Gemini đã sửa: ate → are"
    assert gemini.diff_note(old, old) is None
    assert gemini.diff_note(old, q(old["prompt"], ["often", "rarely"], correct=1)) == "Gemini đã sửa: đáp án A → B"


def reply(obj):
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(obj)}]}}]})


def test_call_gemini_retries(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    seen, waits = [], []

    def handler(request):
        seen.append(request)
        return httpx.Response(429) if len(seen) == 1 else reply({"ok": True})

    out = gemini.call_gemini([{"text": "hi"}], {"type": "object"}, transport=httpx.MockTransport(handler), sleep=waits.append)
    assert out == {"ok": True} and waits == [2]
    assert seen[0].headers["x-goog-api-key"] == "test-key"
    body = json.loads(seen[0].content)
    assert body["generationConfig"]["responseMimeType"] == "application/json"

    always = httpx.MockTransport(lambda r: httpx.Response(500))
    waits.clear()
    with pytest.raises(httpx.HTTPStatusError):
        gemini.call_gemini([{"text": "hi"}], {}, transport=always, sleep=waits.append)
    assert waits == [2, 8]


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

    gemini.run_fix(draft, flags, notes, crop=lambda key, box: b"jpg", call=broken)
    assert len(flags) == 1
    assert notes == [{"path": "sections[0].questions[0]", "text": "Gemini chưa kiểm tra được"}]


def fix_with(reply, flags=None):
    draft, default = draft_with_flagged_question()
    flags = default if flags is None else flags
    notes = []
    gemini.run_fix(draft, flags, notes, crop=lambda key, box: b"jpg", call=lambda parts, schema: reply)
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
    gemini.run_translate(draft, notes, call=lambda parts, schema: {"explanations": ["Chủ ngữ số ít (she) nên dùng goes."]})
    assert draft["exam"]["sections"][0]["questions"][0]["explanation"] == "Chủ ngữ số ít (she) nên dùng goes."
    assert notes == [{"path": "sections[0]", "text": "Đã dịch bằng Gemini — cần duyệt"}]
