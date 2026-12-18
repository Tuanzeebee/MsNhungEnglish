from datetime import datetime, timezone

import pytest

from worker import assist, llm


def q(prompt, options, correct=0):
    return {"prompt": prompt, "explanation": "", "options": [{"content": c, "is_correct": i == correct} for i, c in enumerate(options)]}


def test_diff_note():
    old = q("Train delays ate common in winter.", ["often", "rarely"])
    new = q("Train delays are common in winter.", ["often", "rarely"])
    assert assist.diff_note(old, new) == "AI đã sửa: ate → are"
    assert assist.diff_note(old, old) is None
    assert assist.diff_note(old, q(old["prompt"], ["often", "rarely"], correct=1)) == "AI đã sửa: đáp án A → B"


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
        assist.run_fix(draft, flags, [], crop=lambda key, box: b"jpg", client=Fake(out_of_quota))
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

    assist.run_fix(draft, flags, notes, crop=lambda key, box: b"jpg", client=Fake(broken))
    assert len(flags) == 1
    assert notes == [{"path": "sections[0].questions[0]", "text": "AI chưa kiểm tra được"}]


def fix_with(reply, flags=None):
    draft, default = draft_with_flagged_question()
    flags = default if flags is None else flags
    notes = []
    assist.run_fix(draft, flags, notes, crop=lambda key, box: b"jpg", client=Fake(lambda parts, schema: reply))
    return draft["exam"]["sections"][0]["questions"][0], flags, notes


def test_fix_clears_the_ocr_flag_when_the_model_confirms():
    question, flags, notes = fix_with({"prompt": "She ___ to work.", "options": ["go", "goes", "gone", "going"], "answer": "B"})
    assert flags == []
    assert notes[0]["text"] == "AI đã kiểm tra: không thấy lỗi"


def test_fix_applies_a_text_change_but_keeps_the_flag_for_the_teacher():
    question, flags, notes = fix_with({"prompt": "She ___ to work every day.", "options": ["go", "goes", "gone", "going"], "answer": "B"})
    assert question["prompt"] == "She ___ to work every day."
    assert len(flags) == 1
    assert notes[0]["text"].startswith("AI đã sửa:")


def test_fix_never_changes_the_answer_or_clears_answer_flags():
    answer_flags = [
        {"path": "sections[0].questions[0]", "kind": "answer_mismatch", "message": "Câu 101: bảng đáp án ghi B, lời giải ghi C."},
        {"path": "sections[0].questions[0]", "kind": "low_conf", "message": "Đáp án chỉ có 1 nguồn"},
        {"path": "sections[0].questions[0]", "kind": "low_conf", "message": "Câu 101: số câu trên đề đọc không rõ, máy đoán là câu 101. Cô kiểm tra số câu và đáp án."},
    ]
    question, flags, notes = fix_with({"prompt": "She ___ to work.", "options": ["go", "goes", "gone", "going"], "answer": "C"}, list(answer_flags))
    assert [o["is_correct"] for o in question["options"]] == [False, True, False, False]
    assert flags == answer_flags
    assert "AI nghĩ đáp án là C" in notes[0]["text"]


def test_fix_rejects_a_reply_with_the_wrong_number_of_options():
    question, flags, notes = fix_with({"prompt": "She ___ to work.", "options": ["go", "goes", "gone"], "answer": "B"})
    assert len(question["options"]) == 4
    assert len(flags) == 1
    assert notes == [{"path": "sections[0].questions[0]", "text": "AI chưa kiểm tra được"}]


def test_translate_writes_explanations():
    draft, _ = draft_with_flagged_question()
    notes = []
    assist.run_translate(draft, notes, client=Fake(lambda parts, schema: {"explanations": ["Chủ ngữ số ít (she) nên dùng goes."]}))
    assert draft["exam"]["sections"][0]["questions"][0]["explanation"] == "Chủ ngữ số ít (she) nên dùng goes."
    assert notes == [{"path": "sections[0]", "text": "Đã dịch bằng AI — cần duyệt"}]


def test_flagged_questions_are_checked_side_by_side_and_noted_in_order(monkeypatch):
    """A book without an answer key flags ~170 questions: one call at a time took minutes at 99%."""
    import threading

    monkeypatch.setenv("OPENAI_CONCURRENCY", "2")
    together = threading.Barrier(2, timeout=5)  # breaks unless two calls are in flight at once
    main_thread, ticks = threading.get_ident(), []

    class Pair:
        def call(self, kind, parts, schema, version=1, check=None):
            together.wait()
            return {"prompt": "Q", "options": ["a", "b", "c", "d"], "answer": "A"}

    q = {"prompt": "Q", "explanation": "", "options": [{"content": c, "is_correct": c == "a"} for c in "abcd"]}
    draft = {"exam": {"sections": [{"part": 5, "questions": [dict(q) for _ in range(4)]}]},
             "sources": [{"section": 0, "question": i, "kind": "question", "page_key": "p", "box": [0, 0, 1, 1]} for i in range(4)]}
    flags = [{"path": f"sections[0].questions[{i}]", "kind": "low_conf", "message": "Đáp án chỉ có 1 nguồn"} for i in range(4)]
    notes = []
    assist.run_fix(draft, flags, notes, lambda key, box: b"jpg", Pair(), tick=lambda: ticks.append(threading.get_ident()))
    assert [n["path"] for n in notes] == [f["path"] for f in flags]
    assert all("không thấy lỗi" in n["text"] for n in notes)
    assert ticks == [main_thread] * 4  # the heartbeat uses the worker's only database connection
