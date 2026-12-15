"""Gemini fix-up of flagged questions and Vietnamese explanations. Only call_gemini talks to the network
(httpx); run_fix / run_translate take the call and the crop as functions, so tests use fakes."""

import base64
import difflib
import json
import os
import re
import time

import httpx

URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
RETRY_WAITS = (2, 8)  # seconds before the 2nd and 3rd attempt (429 / 5xx only)
FIX_KINDS = {"low_conf", "answer_mismatch", "answer_missing", "option_count"}  # questions shown to Gemini
OCR_TEXT_FLAG = "chữ OCR chưa rõ"  # the only low_conf message Gemini may clear (draft.py)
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


def call_gemini(parts, schema, transport=None, sleep=time.sleep):
    """One generateContent call with a JSON response schema; returns the parsed JSON.
    429 and 5xx are retried twice (after 2 s, then 8 s); anything else raises."""
    body = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": schema},
    }
    url = URL.format(model=os.environ.get("GEMINI_MODEL", "gemini-2.5-flash"))
    headers = {"x-goog-api-key": os.environ["GEMINI_API_KEY"]}
    with httpx.Client(timeout=60, transport=transport) as client:
        for attempt in range(len(RETRY_WAITS) + 1):
            r = client.post(url, headers=headers, json=body)
            if (r.status_code == 429 or r.status_code >= 500) and attempt < len(RETRY_WAITS):
                sleep(RETRY_WAITS[attempt])
                continue
            r.raise_for_status()
            return json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
    raise AssertionError("unreachable")


def _answer(q):
    return next((LETTERS[i] for i, o in enumerate(q["options"]) if o["is_correct"] and i < len(LETTERS)), None)


def diff_note(old, new):
    """"Gemini đã sửa: ate → are, ..." for at most 3 changed word runs (prompt, then options), or None."""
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
    return "Gemini đã sửa: " + ", ".join(changes[:3]) if changes else None


def fix_question(image_jpeg, question, call=call_gemini, n_options=4):
    """(question with Gemini's text, note or None, Gemini's answer letter). The answer and the explanation
    are kept: the crop has no audio or passage, so Gemini's letter is only reported. A reply without
    exactly n_options options raises."""
    current = {"prompt": question["prompt"], "options": [o["content"] for o in question["options"]], "answer": _answer(question)}
    out = call(
        [
            {"text": FIX_PROMPT + json.dumps(current, ensure_ascii=False)},
            {"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(image_jpeg).decode()}},
        ],
        FIX_SCHEMA,
    )
    if len(out["options"]) != n_options:
        raise ValueError(f"Gemini returned {len(out['options'])} options, expected {n_options}")
    new = {
        **question,
        "prompt": str(out["prompt"]),
        "options": [{"content": str(c), "is_correct": LETTERS[i] == current["answer"]} for i, c in enumerate(out["options"])],
    }
    return new, diff_note(question, new), out.get("answer")


def _indexes(path):
    return tuple(int(x) for x in re.findall(r"\d+", path))


def run_fix(draft, flags, notes, crop, call=call_gemini, tick=lambda: None):
    """Asks Gemini about every flagged question. Gemini's text corrections are applied and noted; flags
    stay for the teacher. Only when Gemini changes nothing and agrees with the answer are the OCR-text
    and option-count flags cleared; answer flags never are. Failure: note "Gemini chưa kiểm tra được".
    crop(page_key, box) -> JPEG bytes of the question's area on the page scan."""
    sections = draft["exam"]["sections"]
    src = {(s["section"], s["question"]): s for s in draft.get("sources", []) if s.get("kind") == "question"}
    paths = sorted({f["path"] for f in flags if f["kind"] in FIX_KINDS and ".questions[" in f["path"]}, key=_indexes)
    for path in paths:
        si, qi = _indexes(path)
        s = src.get((si, qi))
        if not s or si >= len(sections) or qi >= len(sections[si]["questions"]):
            continue  # no scan of this question (Part 1-2): nothing to show Gemini
        try:
            n = 3 if sections[si].get("part") == 2 else 4
            new, note, letter = fix_question(crop(s["page_key"], s["box"]), sections[si]["questions"][qi], call, n)
        except Exception:
            notes.append({"path": path, "text": "Gemini chưa kiểm tra được"})
            continue
        finally:
            tick()
        sections[si]["questions"][qi] = new
        agrees = letter == _answer(new)
        if note is None and agrees:
            flags[:] = [f for f in flags if not (f["path"] == path and _text_flag(f))]
        text = note or "Gemini đã kiểm tra: không thấy lỗi"
        if not agrees:
            text = (note + "; " if note else "") + f"Gemini nghĩ đáp án là {letter or '?'}, cô kiểm tra lại"
        notes.append({"path": path, "text": text})


def _text_flag(f):
    return f["kind"] == "option_count" or (f["kind"] == "low_conf" and OCR_TEXT_FLAG in f["message"])


def translate_group(context, questions, call=call_gemini):
    """Vietnamese explanations for one group (context = transcript or passage), one per question."""
    items = [
        {"prompt": q["prompt"], "options": [o["content"] for o in q["options"]], "answer": _answer(q), "explanation": q["explanation"]}
        for q in questions
    ]
    out = call([{"text": TRANSLATE_PROMPT + json.dumps({"context": context, "questions": items}, ensure_ascii=False)}], TRANSLATE_SCHEMA)
    return [str(x) for x in out["explanations"]]


def run_translate(draft, notes, call=call_gemini, tick=lambda: None):
    """Writes Gemini's Vietnamese explanation into every question, group by group, with a review note."""
    for si, section in enumerate(draft["exam"]["sections"]):
        if not section["questions"]:
            continue
        context = section.get("transcript") or section.get("passage") or ""
        try:
            texts = translate_group(context, section["questions"], call)
        except Exception:
            notes.append({"path": f"sections[{si}]", "text": "Gemini chưa dịch được"})
            continue
        finally:
            tick()
        for q, text in zip(section["questions"], texts):
            q["explanation"] = text
        notes.append({"path": f"sections[{si}]", "text": "Đã dịch bằng Gemini — cần duyệt"})
