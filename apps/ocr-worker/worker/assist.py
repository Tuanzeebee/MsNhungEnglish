"""AI fix-up of flagged questions, answers for tests without a key, and Vietnamese explanations. Requests go through an llm.Client;
run_fix / run_solve / run_translate take the client and the crop as arguments, so tests use fakes."""

import difflib
import json
import re
from concurrent.futures import ThreadPoolExecutor

from worker import llm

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
SOLVE_SCHEMA = {
    "type": "object",
    "properties": {"answers": {"type": "array", "items": {"type": "object", "properties": {
        "id": {"type": "integer"}, "answer": {"type": "string", "enum": list(LETTERS)}, "sure": {"type": "boolean"},
    }, "required": ["id", "answer", "sure"]}}},
    "required": ["answers"],
}
SOLVE_PROMPT = (
    "You are taking a TOEIC test. Answer every question below from its passage, its script (what is said in the audio, "
    "perhaps misheard in places) and the pictures, if any. When the options are only letters, they are read aloud in the "
    "script. Return for each question its id, the letter of the right option, and sure=false when the material does not "
    "settle it.\n"
)
SOLVE_BATCH = 10  # Part 5 sentences per call: they need no shared context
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
    """Asks the model to read again every question whose text or two answers are in doubt. Its text corrections are applied and noted; flags
    stay for the teacher. Only when it changes nothing and agrees with the answer are the OCR-text
    and option-count flags cleared; answer flags never are. Failure: note "AI chưa kiểm tra được".
    crop(page_key, box) -> JPEG bytes of the question's area on the page scan. The questions are asked
    side by side (a book without an answer key flags ~170); notes keep their order, tick() runs here."""
    client = client or llm.default()
    sections = draft["exam"]["sections"]
    src = {(s["section"], s["question"]): s for s in draft.get("sources", []) if s.get("kind") == "question"}
    paths = sorted({f["path"] for f in flags if (f["kind"] == "answer_mismatch" or _text_flag(f)) and ".questions[" in f["path"]}, key=_indexes)

    def ask(si, qi, s):
        old = sections[si]["questions"][qi]
        new, note, letter = fix_question(crop(s["page_key"], s["box"]), old, client)
        if sections[si].get("part") == 6:  # a blank in the passage: its prompt is ours, not the page's
            new = {**new, "prompt": old["prompt"]}
            note = diff_note(old, new)
        return new, note, letter

    with ThreadPoolExecutor(llm.concurrency()) as pool:
        asked = []
        for path in paths:
            si, qi = _indexes(path)
            s = src.get((si, qi))
            # Parts 1-2 print no text, only our placeholders: there is nothing to correct.
            if s and si < len(sections) and qi < len(sections[si]["questions"]) and sections[si].get("part") not in (1, 2):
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


def run_solve(draft, flags, crop, client=None, heard=None, tick=lambda: None):
    """Answers the questions that have none (answer_missing) from their passage, script or picture, and returns how
    many. heard: {section index: what whisper heard}, for listening groups without a printed script. The teacher gets
    one flag for the lot plus one for each answer the model is not sure of; a question it cannot answer keeps its flag."""
    client = client or llm.default()
    heard, sections = heard or {}, draft["exam"]["sections"]
    missing = {f["path"]: f for f in flags if f["kind"] == "answer_missing"}
    todo, part5 = [], []
    pictured = {x["section"] for x in draft["sources"] if x["kind"] != "question"}
    for si, s in enumerate(sections):
        wanted = [(si, qi) for qi in range(len(s["questions"])) if f"sections[{si}].questions[{qi}]" in missing]
        if not wanted:
            continue
        if s.get("part") == 5 or (s.get("part") is None and not s.get("passage") and si not in pictured):  # a lone question
            part5 += wanted
        elif s.get("part") is None and not s.get("passage"):  # a teacher's question with a picture: asked alone with it
            todo.append(wanted)
        elif s.get("passage") or s.get("transcript") or heard.get(si) or (s.get("part") in (6, 7) and s.get("image_urls")):
            todo.append(wanted)  # else a listening group nobody heard: nothing to solve it from
    todo += [part5[i : i + SOLVE_BATCH] for i in range(0, len(part5), SOLVE_BATCH)]

    def ask(wanted):
        groups, pictures = [], []
        for k, (si, qi) in enumerate(wanted, 1):
            s = sections[si]
            if not groups or groups[-1][0] != si:
                script = s.get("transcript") or heard.get(si)
                groups.append((si, {**({"passage": s["passage"]} if s.get("passage") else {}), **({"script": script} if script else {}), "questions": []}))
                if not s.get("passage"):  # a passage was read as text; photos and charts were not
                    pictures += [crop(x["page_key"], x["box"]) for x in draft["sources"] if x["section"] == si and x["kind"] != "question"]
            q = s["questions"][qi]
            groups[-1][1]["questions"].append({"id": k, "prompt": q["prompt"], "options": dict(zip(LETTERS, (o["content"] for o in q["options"])))})
        text = SOLVE_PROMPT + json.dumps([g for _, g in groups], ensure_ascii=False)
        return client.call("solve", [{"text": text}, *map(llm.image_part, pictures)], SOLVE_SCHEMA)["answers"]

    solved = 0
    with ThreadPoolExecutor(llm.concurrency()) as pool:
        asked = [(wanted, pool.submit(ask, wanted)) for wanted in todo]
        try:
            for wanted, reply in asked:
                try:
                    answers = reply.result()
                except (llm.QuotaExhausted, llm.CallCapReached):
                    raise
                except Exception:  # the questions keep their flag
                    answers = []
                finally:
                    tick()
                for a in answers:
                    if 1 <= a["id"] <= len(wanted):
                        si, qi = wanted[a["id"] - 1]
                        solved += _answer_with(sections[si]["questions"][qi], a, flags, missing, f"sections[{si}].questions[{qi}]")
        except BaseException:  # out of quota, or the job is no longer ours: make no more paid calls
            pool.shutdown(wait=False, cancel_futures=True)
            raise
        finally:
            if solved:
                flags.append({"path": "", "kind": "low_conf", "message": f"AI đã tự giải {solved} câu không có đáp án và có thể giải sai. "
                              "Cô xem lướt rồi bấm “Đã kiểm tra”."})
    return solved


def _answer_with(question, a, flags, missing, path):
    """Marks a["answer"] as the question's answer and settles its flag; 0 when it is no option or already answered."""
    i = LETTERS.find(a["answer"])
    if path not in missing or _answer(question) or not 0 <= i < len(question["options"]):
        return 0
    question["options"][i]["is_correct"] = True
    f = missing.pop(path)
    at = flags.index(f)
    flags[at : at + 1] = [] if a["sure"] else [{"path": path, "kind": "low_conf", "message":
                          f"{f['message'].split(':')[0]}: AI chọn {a['answer']} nhưng không chắc, cô xem lại."}]
    return 1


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
