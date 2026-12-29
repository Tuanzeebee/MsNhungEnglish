import json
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


def test_fix_keeps_the_printed_number():
    draft, flags = draft_with_flagged_question()
    draft["exam"]["sections"][0]["questions"][0]["number"] = 101
    reply = {"prompt": "She ___ to work every day.", "options": ["go", "goes", "gone", "going"], "answer": "B"}
    assist.run_fix(draft, flags, [], crop=lambda key, box: b"jpg", client=Fake(lambda parts, schema: reply))
    assert draft["exam"]["sections"][0]["questions"][0]["number"] == 101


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
    flags = [{"path": f"sections[0].questions[{i}]", "kind": "low_conf", "message": "Câu 1: chữ chưa rõ"} for i in range(4)]
    notes = []
    assist.run_fix(draft, flags, notes, lambda key, box: b"jpg", Pair(), tick=lambda: ticks.append(threading.get_ident()))
    assert [n["path"] for n in notes] == [f"sections[0].questions[{i}]" for i in range(4)]
    assert flags == []  # the text was confirmed
    assert all("không thấy lỗi" in n["text"] for n in notes)
    assert ticks == [main_thread] * 4  # the heartbeat uses the worker's only database connection


def test_fix_leaves_placeholders_and_questions_that_only_lack_an_answer_alone():
    """Parts 1-2 print no text: asked to match the scan, the model wrote "[Option A not visible]" over them."""
    sections = [{"part": 1, "questions": [q("", list("ABCD"))]}, {"part": 5, "questions": [q("She ___.", list("wxyz"))]}]
    draft = {"exam": {"sections": sections},
             "sources": [{"section": i, "question": 0, "kind": "question", "page_key": "p", "box": [0, 0, 1, 1]} for i in (0, 1)]}
    flags = [{"path": "sections[0].questions[0]", "kind": "low_conf", "message": "Câu 1: chữ chưa rõ"},
             {"path": "sections[1].questions[0]", "kind": "answer_missing", "message": "Câu 101: Không tìm thấy đáp án"}]
    assist.run_fix(draft, flags, [], lambda key, box: b"jpg", Fake(lambda *_: pytest.fail("nothing to correct")))


def test_fix_keeps_the_prompt_of_a_part_6_blank():
    draft = {"exam": {"sections": [{"part": 6, "questions": [q("Chọn đáp án cho chỗ trống số 131.", ["go", "", "c", "d"])]}]},
             "sources": [{"section": 0, "question": 0, "kind": "question", "page_key": "p", "box": [0, 0, 1, 1]}]}
    flags = [{"path": "sections[0].questions[0]", "kind": "option_count", "message": "Câu 131: tách được 3 lựa chọn, cần 4."}]
    assist.run_fix(draft, flags, [], lambda key, box: b"jpg", Fake(lambda *_: {"prompt": "131.", "options": list("abcd"), "answer": "A"}))
    got = draft["exam"]["sections"][0]["questions"][0]
    assert got["prompt"] == "Chọn đáp án cho chỗ trống số 131." and [o["content"] for o in got["options"]] == list("abcd")


def unanswered():
    """Part 3 without a script, Part 5 x 2, Part 7 with its passage: no question has an answer."""
    none = lambda prompt: {**q(prompt, ["w", "x", "y", "z"]), "options": [{"content": c, "is_correct": False} for c in "wxyz"]}
    sections = [{"part": 3, "transcript": "", "questions": [none("What?")]}, {"part": 5, "questions": [none("A ___")]},
                {"part": 5, "questions": [none("B ___")]}, {"part": 7, "passage": "Memo", "questions": [none("Why?"), none("Who?")]}]
    paths = [(si, qi) for si, s in enumerate(sections) for qi in range(len(s["questions"]))]
    flags = [{"path": f"sections[{si}].questions[{qi}]", "kind": "answer_missing", "message": f"Câu {n}: Không tìm thấy đáp án"}
             for n, (si, qi) in zip((32, 101, 102, 147, 148), paths)]
    return {"exam": {"sections": sections}, "sources": []}, flags


def letters(draft):
    return ["".join("ABCD"[i] for i, o in enumerate(x["options"]) if o["is_correct"]) for s in draft["exam"]["sections"] for x in s["questions"]]


def test_solve_fills_missing_answers_and_leaves_one_line_to_approve():
    draft, flags = unanswered()
    seen = []

    def solver(parts, schema):
        groups = json.loads(parts[0]["text"].split("\n", 1)[1])
        seen.append(groups)
        ids = [x["id"] for g in groups for x in g["questions"]]
        return {"answers": [{"id": i, "answer": "B", "sure": i != 2} for i in ids]}

    assist.run_solve(draft, flags, lambda key, box: b"jpg", Fake(solver))
    assert letters(draft) == ["", "B", "B", "B", "B"]  # Part 3 has no script: nothing to solve it from
    assert sorted(len(g) for g in seen) == [1, 2]  # Part 5 questions share a call
    assert any(g[0].get("passage") == "Memo" for g in seen)
    assert [(f["path"], f["kind"]) for f in flags] == [
        ("sections[0].questions[0]", "answer_missing"),
        ("sections[2].questions[0]", "low_conf"), ("sections[3].questions[1]", "low_conf"),  # not sure
        ("", "low_conf")]
    assert flags[1]["message"] == "Câu 102: AI chọn B nhưng không chắc, cô xem lại."
    assert flags[-1]["message"].startswith("AI đã tự giải 4 câu")


def test_solve_uses_what_whisper_heard_and_never_touches_a_known_answer():
    draft, flags = unanswered()
    draft["exam"]["sections"][3]["questions"][0]["options"][3]["is_correct"] = True
    flags = [f for f in flags if f["message"][:7] != "Câu 147"]
    seen = []

    def solver(parts, schema):
        groups = json.loads(parts[0]["text"].split("\n", 1)[1])
        seen.append(groups)
        return {"answers": [{"id": x["id"], "answer": "A", "sure": True} for g in groups for x in g["questions"]]}

    assist.run_solve(draft, flags, lambda key, box: b"jpg", Fake(solver), heard={0: "M: Hello."})
    assert letters(draft) == ["A", "A", "A", "D", "A"]
    assert any(g[0].get("script") == "M: Hello." for g in seen)
    assert [f["path"] for f in flags] == [""]


def test_solve_keeps_the_flag_when_the_reply_is_useless():
    draft, flags = unanswered()
    before = [dict(f) for f in flags]
    assist.run_solve(draft, flags, lambda key, box: b"jpg", Fake(lambda *_: {"answers": [{"id": 1, "answer": "E", "sure": True}, {"id": 99, "answer": "A", "sure": True}]}))
    assert flags == before and set(letters(draft)) == {""}


def test_solve_without_part():
    none = lambda prompt: {**q(prompt, list("wxyz")), "options": [{"content": c, "is_correct": False} for c in "wxyz"]}
    sections = [{"part": None, "passage": None, "questions": [none("A ___")]}, {"part": None, "passage": None, "questions": [none("B ___")]},
                {"part": None, "passage": "Story", "questions": [none("Why?"), none("Who?")]}]
    flags = [{"path": f"sections[{si}].questions[{qi}]", "kind": "answer_missing", "message": f"Câu {n}: Không tìm thấy đáp án"}
             for n, (si, qi) in enumerate([(0, 0), (1, 0), (2, 0), (2, 1)], 1)]
    seen = []

    def solver(parts, schema):
        groups = json.loads(parts[0]["text"].split("\n", 1)[1])
        seen.append(groups)
        return {"answers": [{"id": x["id"], "answer": "B", "sure": True} for g in groups for x in g["questions"]]}

    assist.run_solve({"exam": {"sections": sections}, "sources": []}, flags, lambda key, box: b"jpg", Fake(solver))
    assert sorted(len(g) for g in seen) == [1, 2]  # the two lone questions share a call, like Part 5
    assert any(g[0].get("passage") == "Story" and len(g[0]["questions"]) == 2 for g in seen)
    assert letters({"exam": {"sections": sections}}) == ["B"] * 4


def test_solve_a_lone_question_with_a_picture_on_its_own():
    none = lambda prompt: {**q(prompt, list("wxyz")), "options": [{"content": c, "is_correct": False} for c in "wxyz"]}
    sections = [{"part": None, "passage": None, "questions": [none("A ___")]}, {"part": None, "passage": None, "questions": [none("What is it?")]},
                {"part": None, "passage": None, "questions": [none("C ___")]}]
    flags = [{"path": f"sections[{si}].questions[0]", "kind": "answer_missing", "message": f"Câu {si + 1}: Không tìm thấy đáp án"} for si in range(3)]
    sources = [{"section": 1, "question": 0, "kind": "image", "page_key": "p", "box": [0, 0, 1, 1]}]
    seen = []

    def solver(parts, schema):
        groups = json.loads(parts[0]["text"].split("\n", 1)[1])
        seen.append(([x["prompt"] for g in groups for x in g["questions"]], len(parts) - 1))
        return {"answers": [{"id": x["id"], "answer": "B", "sure": True} for g in groups for x in g["questions"]]}

    assist.run_solve({"exam": {"sections": sections}, "sources": sources}, flags, lambda key, box: b"jpg", Fake(solver))
    assert sorted(seen) == [(["A ___", "C ___"], 0), (["What is it?"], 1)]  # the picture goes only with its question
    assert letters({"exam": {"sections": sections}}) == ["B"] * 3
