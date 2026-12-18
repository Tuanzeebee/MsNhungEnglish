"""AI fix-up of flagged questions and Vietnamese explanations. Requests go through an llm.Client;
run_fix / run_translate take the client and the crop as arguments, so tests use fakes."""

import difflib
import json
import re
from concurrent.futures import ThreadPoolExecutor

from worker import llm

FIX_KINDS = {"low_conf", "answer_mismatch", "answer_missing", "option_count"}  # questions shown to the model
OCR_TEXT_FLAG = "chưa rõ"  # the only low_conf messages the model may clear (draft.py; older drafts say "chữ OCR chưa rõ")
LETTERS = "ABCD"

FIX_SCHEMA = {
    "type": "object",
    "properties": {
        "prompt": {"type": "string"},
        "options": {"type": "array", "items": {"type": "string"}},
        "answer": {"type": "string", "enum": list(LETTERS)},
    },
    "required": ["prompt", "options", "answer"],
}
FIX_PROMPT = (
    "The image is one question from a TOEIC test book. The JSON is the same question read by OCR and may "
    "contain OCR mistakes. Correct the prompt and the options so they match the image exactly; do not "
    "rephrase anything. Keep the option order and return every option of the image. 'answer' is the "
    "letter you think is correct.\n"
)
TRANSLATE_SCHEMA = {
    "type": "object",
    "properties": {"explanations": {"type": "array", "items": {"type": "string"}}},
    "required": ["explanations"],
}
TRANSLATE_PROMPT = (
    "You help a Vietnamese English teacher. For each TOEIC question below write a short explanation in "
    "Vietnamese of why the correct option is right, quoting the evidence from the context. Keep English "
    "terms and quotes in English inside parentheses. If an explanation is already given, translate it to "
    "Vietnamese instead. Return one explanation per question, in order.\n"
)


def _answer(q):
    return next((LETTERS[i] for i, o in enumerate(q["options"]) if o["is_correct"] and i < len(LETTERS)), None)


def diff_note(old, new):
    """"AI đã sửa: ate → are, ..." for at most 3 changed word runs (prompt, then options), or None."""
    changes = []
    pairs = [(old["prompt"], new["prompt"])] + [
        (a["content"], b["content"]) for a, b in zip(old["options"], new["options"])
    ]
    for a, b in pairs:
        wa, wb = a.split(), b.split()
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(a=wa, b=wb).get_opcodes():
            if op != "equal":
                changes.append(f"{' '.join(wa[i1:i2]) or '∅'} → {' '.join(wb[j1:j2]) or '∅'}")
    if _answer(old) != _answer(new):
        changes.append(f"đáp án {_answer(old) or '?'} → {_answer(new)}")
    return "AI đã sửa: " + ", ".join(changes[:3]) if changes else None


def fix_question(image_jpeg, question, client, n_options=4):
    """(question with the model's text, note or None, the model's answer letter). The answer and the explanation
    are kept: the crop has no audio or passage, so the model's letter is only reported. A reply without
    exactly n_options options raises."""
    current = {"prompt": question["prompt"], "options": [o["content"] for o in question["options"]], "answer": _answer(question)}
    out = client.call("fix", [{"text": FIX_PROMPT + json.dumps(current, ensure_ascii=False)}, llm.image_part(image_jpeg)], FIX_SCHEMA)
    if len(out["options"]) != n_options:
        raise ValueError(f"the model returned {len(out['options'])} options, expected {n_options}")
    new = {
        **question,
        "prompt": str(out["prompt"]),
        "options": [{"content": str(c), "is_correct": LETTERS[i] == current["answer"]} for i, c in enumerate(out["options"])],
    }
    return new, diff_note(question, new), out.get("answer")


def _indexes(path):
    return tuple(int(x) for x in re.findall(r"\d+", path))


def run_fix(draft, flags, notes, crop, client=None, tick=lambda: None):
    """Asks the model about every flagged question. Its text corrections are applied and noted; flags
    stay for the teacher. Only when it changes nothing and agrees with the answer are the OCR-text
    and option-count flags cleared; answer flags never are. Failure: note "AI chưa kiểm tra được".
    crop(page_key, box) -> JPEG bytes of the question's area on the page scan. The questions are asked
    side by side (a book without an answer key flags ~170); notes keep their order, tick() runs here."""
    client = client or llm.default()
    sections = draft["exam"]["sections"]
    src = {(s["section"], s["question"]): s for s in draft.get("sources", []) if s.get("kind") == "question"}
    paths = sorted({f["path"] for f in flags if f["kind"] in FIX_KINDS and ".questions[" in f["path"]}, key=_indexes)

    def ask(si, qi, s):
        n = 3 if sections[si].get("part") == 2 else 4
        return fix_question(crop(s["page_key"], s["box"]), sections[si]["questions"][qi], client, n)

    with ThreadPoolExecutor(llm.concurrency()) as pool:
        asked = []
        for path in paths:
            si, qi = _indexes(path)
            s = src.get((si, qi))
            if s and si < len(sections) and qi < len(sections[si]["questions"]):  # else no scan (Part 1-2): nothing to show
                asked.append((path, si, qi, pool.submit(ask, si, qi, s)))
        try:
            _apply_fixes(asked, sections, flags, notes, tick)
        except BaseException:  # out of quota, or the job is no longer ours: make no more paid calls
            pool.shutdown(wait=False, cancel_futures=True)
            raise


def _apply_fixes(asked, sections, flags, notes, tick):
    for path, si, qi, answer in asked:
        try:
            new, note, letter = answer.result()
        except (llm.QuotaExhausted, llm.CallCapReached):
            raise
        except Exception:
            notes.append({"path": path, "text": "AI chưa kiểm tra được"})
            continue
        finally:
            tick()
        sections[si]["questions"][qi] = new
        agrees = letter == _answer(new)
        if note is None and agrees:
            flags[:] = [f for f in flags if not (f["path"] == path and _text_flag(f))]
        text = note or "AI đã kiểm tra: không thấy lỗi"
        if not agrees:
            text = (note + "; " if note else "") + f"AI nghĩ đáp án là {letter or '?'}, cô kiểm tra lại"
        notes.append({"path": path, "text": text})


def _text_flag(f):
    return f["kind"] == "option_count" or (f["kind"] == "low_conf" and OCR_TEXT_FLAG in f["message"])


def translate_group(context, questions, client):
    """Vietnamese explanations for one group (context = transcript or passage), one per question."""
    items = [
        {"prompt": q["prompt"], "options": [o["content"] for o in q["options"]], "answer": _answer(q), "explanation": q["explanation"]}
        for q in questions
    ]
    out = client.call("translate", [{"text": TRANSLATE_PROMPT + json.dumps({"context": context, "questions": items}, ensure_ascii=False)}], TRANSLATE_SCHEMA)
    return [str(x) for x in out["explanations"]]


def run_translate(draft, notes, client=None, tick=lambda: None):
    """Writes the model's Vietnamese explanation into every question, group by group, with a review note."""
    client = client or llm.default()
    for si, section in enumerate(draft["exam"]["sections"]):
        if not section["questions"]:
            continue
        context = section.get("transcript") or section.get("passage") or ""
        try:
            texts = translate_group(context, section["questions"], client)
        except (llm.QuotaExhausted, llm.CallCapReached):
            raise
        except Exception:
            notes.append({"path": f"sections[{si}]", "text": "AI chưa dịch được"})
            continue
        finally:
            tick()
        for q, text in zip(section["questions"], texts):
            q["explanation"] = text
        notes.append({"path": f"sections[{si}]", "text": "Đã dịch bằng AI — cần duyệt"})
