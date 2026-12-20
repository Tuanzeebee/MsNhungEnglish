"""AI readers for one page image each: a question page, one test's answer grid, a transcript or
solution page. Replies are checked and normalized here; anything unusable raises ValueError.
Pure apart from client.call."""

import re
import unicodedata
from dataclasses import dataclass

from worker import llm

LETTERS = "ABCD"
PAD = 0.015  # the model's boxes are tight: keep this share of the page around them


@dataclass(frozen=True)
class Box:
    page: int
    x: int
    y: int
    w: int
    h: int


@dataclass
class PageQuestion:
    number: int
    prompt: str
    options: list  # texts in letter order; "" where a letter was not read
    unclear: bool
    box: Box | None


@dataclass
class Block:
    first: int
    last: int
    kind: str  # picture | passage
    box: Box | None
    text: str


def pad_box(box, width, height, pad=PAD):
    x0, y0 = max(round(box.x - pad * width), 0), max(round(box.y - pad * height), 0)
    x1, y1 = min(round(box.x + box.w + pad * width), width), min(round(box.y + box.h + pad * height), height)
    return Box(box.page, x0, y0, x1 - x0, y1 - y0)


def box_px(box_2d, width, height, page, pad=PAD):
    """The model's [xmin, ymin, xmax, ymax] in page pixels as a padded Box inside the width x height page."""
    if not isinstance(box_2d, list) or len(box_2d) != 4 or not all(isinstance(v, (int, float)) for v in box_2d):
        return None
    x0, y0, x1, y1 = (round(min(max(v, 0), top)) for v, top in zip(box_2d, (width, height, width, height)))
    if x1 <= x0 or y1 <= y0:
        return None
    return pad_box(Box(page, x0, y0, x1 - x0, y1 - y0), width, height, pad)


def _need(reply, *keys):
    if not isinstance(reply, dict) or any(not isinstance(reply.get(k), list) for k in keys):
        raise ValueError(f"AI reply lacks {keys}: {str(reply)[:200]}")
    return [reply[k] for k in keys]


def _ask(client, kind, parts, schema, *keys):
    """The reply's lists for keys; a reply without them raises and is never cached."""
    return _need(client.call(kind, parts, schema, check=lambda r: _need(r, *keys)), *keys)


def _number(v, top=200):
    return v if isinstance(v, int) and 1 <= v <= top else None


def _options(raw):
    slots = {}
    for o in raw or []:
        letter = str(o.get("letter", "")).strip().upper() if isinstance(o, dict) else ""
        if len(letter) == 1 and letter in LETTERS:
            slots.setdefault(LETTERS.index(letter), str(o.get("text", "")).strip())
    return [slots.get(i, "") for i in range(max(slots) + 1)] if slots else []


QUESTIONS_PROMPT = (
    "This is one page of a scanned TOEIC test book. Return every question printed on it: its number, the prompt "
    "(empty if none is printed), its options keyed by their printed letter with the text exactly as printed, "
    "unclear=true when some words of the question cannot be read with confidence, and box_2d around the question "
    "and its options. Also return 'blocks': every photograph, chart, table, form or reading passage on the page "
    "with the question numbers it belongs to (first, last), kind (picture or passage), box_2d, and for a passage "
    "its full text. Every box_2d is [xmin, ymin, xmax, ymax] in pixels of this image, which is {w} pixels wide "
    "and {h} pixels high."  # pixels of the unscaled page: on a 0-1000 scale tables came out cut in half (ADR 0003)
)
BOX = {"type": "array", "items": {"type": "integer"}}
QUESTIONS_SCHEMA = {
    "type": "object",
    "properties": {
        "questions": {"type": "array", "items": {"type": "object", "properties": {
            "number": {"type": "integer"},
            "prompt": {"type": "string"},
            "unclear": {"type": "boolean"},
            "box_2d": BOX,
            "options": {"type": "array", "items": {"type": "object", "properties": {
                "letter": {"type": "string", "enum": list(LETTERS)}, "text": {"type": "string"}}, "required": ["letter", "text"]}},
        }, "required": ["number", "prompt", "options", "unclear"]}},
        "blocks": {"type": "array", "items": {"type": "object", "properties": {
            "first": {"type": "integer"},
            "last": {"type": "integer"},
            "kind": {"type": "string", "enum": ["picture", "passage"]},
            "box_2d": BOX,
            "text": {"type": "string"},
        }, "required": ["first", "last", "kind", "box_2d"]}},
    },
    "required": ["questions", "blocks"],
}


CUSTOM_OPENING = "This is one page of an English test or exercise."


def read_questions(jpeg, page, size, client, snap=lambda box: box, source="toeic"):
    """(questions, blocks) of one question page; size = (width, height) of the page image in pixels.
    snap(Box) -> Box corrects a question's box before it is padded (crops.snap, which needs the image).
    source "custom": a teacher's own exam, not a TOEIC book."""
    w, h = size
    prompt = QUESTIONS_PROMPT.format(w=w, h=h)
    if source == "custom":
        prompt = prompt.replace("This is one page of a scanned TOEIC test book.", CUSTOM_OPENING)
    top = 999 if source == "custom" else 200  # past 200 the draft says so instead of losing them quietly
    raw_q, raw_b = _ask(client, "questions", [{"text": prompt}, llm.image_part(jpeg)], QUESTIONS_SCHEMA, "questions", "blocks")
    questions = []
    for q in raw_q:
        n = _number(q.get("number"), top) if isinstance(q, dict) else None
        if n:
            box = box_px(q.get("box_2d"), w, h, page, pad=0)
            questions.append(PageQuestion(n, str(q.get("prompt") or "").strip(), _options(q.get("options")),
                                          bool(q.get("unclear")), box and pad_box(snap(box), w, h)))
    blocks = []
    for b in raw_b:
        first, last = (_number(b.get("first"), top), _number(b.get("last"), top)) if isinstance(b, dict) else (None, None)
        if first and last and first <= last and b.get("kind") in ("picture", "passage"):
            blocks.append(Block(first, last, b["kind"], box_px(b.get("box_2d"), w, h, page), str(b.get("text") or "").strip()))
    return questions, blocks


KEY_PROMPT = (
    "This page is a TOEIC answer key or an answer sheet with one grid per test. Look only at the grid of TEST {test_no}. "
    "Return 'question_1': everything printed beside the first question number of that grid, exactly as printed. "
    "Return 'style': one_letter when each question shows only its answer letter; choices_one_marked when each question "
    "shows all its choices (a b c d) with one filled in; choices_unmarked when each question shows all its choices and "
    "none is filled in: an empty answer sheet that gives no answers. Return 'cells': every cell of that grid in reading "
    "order as 'number letter' strings, e.g. '1 B'; empty for choices_unmarked."
)
# Copying question 1 before judging the style is what works: asked only "is it blank?", the model still made up 100
# answers for an empty bubble sheet in 1 of 6 reads (0 of 24 this way).
KEY_SCHEMA = {
    "type": "object",
    "properties": {
        "question_1": {"type": "string"},
        "style": {"type": "string", "enum": ["one_letter", "choices_one_marked", "choices_unmarked"]},
        "cells": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["question_1", "style", "cells"],
}
CELL = re.compile(r"\s*(\d{1,3})\s*\(?\s*([A-Da-d])\s*\)?\s*$")


def read_key(jpeg, test_no, client):
    """{question: letter} of TEST test_no's grid on an answer-key page (one grid per call: a whole page in
    one reply stops partway). {} for an answer sheet, which the page map's thumbnails pass off as a key: the model
    makes up letters for it, so its own words must add up (one letter beside question 1, the same as cell 1)."""
    parts = [{"text": KEY_PROMPT.format(test_no=test_no)}, llm.image_part(jpeg)]
    reply = client.call("key", parts, KEY_SCHEMA, check=lambda r: _need(r, "cells"))
    (cells,) = _need(reply, "cells")
    out = {}
    for cell in cells:
        m = CELL.match(str(cell))
        if m and _number(int(m.group(1))):
            out.setdefault(int(m.group(1)), m.group(2).upper())
    copied = re.findall("[A-D]", unicodedata.normalize("NFKC", str(reply.get("question_1"))).upper())  # ⓐ -> a
    if not out or reply.get("style") != "one_letter" or copied != [out[min(out)]]:
        return {}
    return out


TRANSCRIPT_PROMPT = (
    "This is one page of the transcript or the solutions of a TOEIC test. Return 'segments': the script of each "
    "question or question group on the page (first and last question number, text as printed; skip translations "
    "into other languages). Return 'marked': every question whose correct answer is shown on the page (printed "
    "in red or bold, circled, or written as the answer) with that letter."
)
TRANSCRIPT_SCHEMA = {
    "type": "object",
    "properties": {
        "segments": {"type": "array", "items": {"type": "object", "properties": {
            "first": {"type": "integer"}, "last": {"type": "integer"}, "text": {"type": "string"}}, "required": ["first", "last", "text"]}},
        "marked": {"type": "array", "items": {"type": "object", "properties": {
            "number": {"type": "integer"}, "letter": {"type": "string", "enum": list(LETTERS)}}, "required": ["number", "letter"]}},
    },
    "required": ["segments", "marked"],
}


def read_transcript(jpeg, client):
    """([(first, last, text)], {question: marked letter}) of one transcript or solution page."""
    raw_s, raw_m = _ask(client, "transcript", [{"text": TRANSCRIPT_PROMPT}, llm.image_part(jpeg)], TRANSCRIPT_SCHEMA, "segments", "marked")
    segments = []
    for s in raw_s:
        first, last = (_number(s.get("first")), _number(s.get("last"))) if isinstance(s, dict) else (None, None)
        if first and last and first <= last and str(s.get("text", "")).strip():
            segments.append((first, last, str(s["text"]).strip()))
    marked = {}
    for m in raw_m:
        n = _number(m.get("number")) if isinstance(m, dict) else None
        letter = str(m.get("letter", "")).upper() if isinstance(m, dict) else ""
        if n and len(letter) == 1 and letter in LETTERS:
            marked.setdefault(n, letter)
    return segments, marked
