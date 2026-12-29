"""Builds a test's question groups from the model's page reads. Pure: no I/O, no model calls.

A TOEIC test is numbered the same way every time, so parts and most groups come from the numbers:
Part 1–2 and 5 one question per group, Part 3–4 three, Part 6 four, Part 7 as its passages say."""

import re
from dataclasses import dataclass, field

from worker.reader import Block, Box, PageQuestion

PARTS = ((1, 6), (7, 31), (32, 70), (71, 100), (101, 130), (131, 146), (147, 200))
SPEAKER = re.compile(r"\b[MW]-[A-Z][a-z]\b|^\s*[MW]\d?\s*:", re.M)  # "M-Cn", "W:": a script, which gives answers away
FIXED = {3: (32, 3), 4: (71, 3), 6: (131, 4)}  # part: (first number, group size)


@dataclass
class PageRead:
    page_key: str
    priority: int  # 0: a file in the Test's folder, 1: a whole-book file (read first wins within a priority)
    questions: list  # PageQuestion
    blocks: list  # Block


@dataclass
class Question:
    number: int
    prompt: str
    options: list
    unclear: bool
    page_key: str | None
    box: Box | None


@dataclass
class Image:
    page_key: str
    box: Box
    kind: str  # photo | passage
    url: str | None = None  # set once the crop is stored


@dataclass
class Group:
    part: int
    first: int
    last: int
    questions: list
    passage: str | None
    images: list = field(default_factory=list)


def part_of(n):
    return next(p for p, (a, b) in enumerate(PARTS, 1) if a <= n <= b)


def _span(n, part, passages):
    if part in FIXED:
        start, size = FIXED[part]
        first = start + (n - start) // size * size
        return first, first + size - 1
    if part == 7:
        return next(((a, b) for a, b in passages if a <= n <= b), (n, n))
    return n, n


def _passage_spans(blocks):
    """Part 7 passage ranges in reading order; a range overlapping an earlier different one is dropped."""
    spans = []
    for b in blocks:
        r = (b.first, b.last)
        if part_of(b.first) == 7 and b.kind == "passage" and r not in spans and not any(a <= r[1] and r[0] <= c for a, c in spans):
            spans.append(r)
    return spans


def groups(pages):
    """[Group] of one test, ordered by number. Pages with a lower priority win a number read twice."""
    ordered = sorted(pages, key=lambda p: p.priority)  # stable: keeps page order within a priority
    questions, blocks = {}, []
    for p in ordered:
        for q in p.questions:
            held = questions.get(q.number)
            if held is None or (q.options and not held.options):  # a heading ("Questions 181-185 refer to…") only names it
                questions[q.number] = Question(q.number, q.prompt, q.options, q.unclear, p.page_key, q.box)
        for b in p.blocks:  # a picture/passage a lower priority already has is the same one, read twice
            if not any(o.kind == b.kind and o.first <= b.last and b.first <= o.last and prio < p.priority
                       for prio, _, o in blocks):
                blocks.append((p.priority, p.page_key, b))
    if any(n <= 100 for n in questions):  # Part 1-2 print no text: placeholders, the audio carries them
        for n in range(1, 32):
            q = questions.get(n)
            questions[n] = Question(n, "", [], False, q.page_key if q else None, q.box if q else None)
    passages = _passage_spans([b for _, _, b in blocks])
    by_span = {}
    for n in sorted(questions):
        part = part_of(n)
        first, last = _span(n, part, passages)
        g = by_span.setdefault((first, last), Group(part, first, last, [], None))
        g.questions.append(questions[n])
    out = sorted(by_span.values(), key=lambda g: g.first)
    for g in out:
        texts = []
        # A printed table may be read as a passage: in Part 3-4 it stands in for a picture nobody found.
        tables_too = (g.part in (3, 4) and any("look at the graphic" in q.prompt.lower() for q in g.questions)
                      and not any(b.kind == "picture" and b.box and b.first <= g.last and g.first <= b.last for _, _, b in blocks))
        for _, key, b in blocks:
            if b.box is None or b.last < g.first or b.first > g.last:
                continue
            if g.part in (6, 7) and b.kind == "passage":
                if (b.first, b.last) in passages or g.part == 6:
                    g.images.append(Image(key, b.box, "passage"))
                    texts += [b.text] if b.text else []
            elif (g.part in (1, 3, 4, 7) and b.kind == "picture") or (tables_too and not SPEAKER.search(b.text)):
                g.images.append(Image(key, b.box, "photo"))
        g.passage = "\n\n".join(texts) if texts else None
    return out



def _merged(pages):
    """{number: Question} and [(priority, page_key, Block)] of pages; a lower priority wins a number read twice."""
    questions, blocks = {}, []
    for p in sorted(pages, key=lambda p: p.priority):  # stable: keeps page order within a priority
        for q in p.questions:
            held = questions.get(q.number)
            if held is None or (q.options and not held.options):  # a heading only names the question
                questions[q.number] = Question(q.number, q.prompt, q.options, q.unclear, p.page_key, q.box)
        for b in p.blocks:
            blocks.append((p.priority, p.page_key, b))
    return questions, blocks


def custom_groups(pages):
    """[Group] of a teacher's own exam (no parts): one question each, except questions sharing a passage
    of two or more of them, which form one group with its text and crops. A picture goes to the group
    holding its first number."""
    questions, blocks = _merged(pages)
    spans = _passage_spans_any([b for _, _, b in blocks])
    by_span = {}
    for n in sorted(questions):
        first, last = next(((a, b) for a, b in spans if a <= n <= b), (n, n))
        by_span.setdefault((first, last), Group(None, first, last, [], None)).questions.append(questions[n])
    out = sorted(by_span.values(), key=lambda g: g.first)
    for g in out:
        texts = []
        for _, key, b in blocks:
            if b.box is None:
                continue
            if b.kind == "passage" and (b.first, b.last) == (g.first, g.last) and g.first < g.last:
                g.images.append(Image(key, b.box, "passage"))
                texts += [b.text] if b.text else []
            elif b.kind == "picture" and g.first <= b.first <= g.last:
                g.images.append(Image(key, b.box, "photo"))
        g.passage = "\n\n".join(texts) if texts else None
    return out


def _passage_spans_any(blocks):
    """Passage ranges of two or more questions, in reading order; one overlapping an earlier one is dropped."""
    spans = []
    for b in blocks:
        r = (b.first, b.last)
        if b.kind == "passage" and b.first < b.last and r not in spans and not any(a <= r[1] and r[0] <= c for a, c in spans):
            spans.append(r)
    return spans


def transcripts(segments, groups):
    """{group.first: script} for listening groups; a segment goes to the group holding its first number."""
    out = {}
    for first, _, text in segments:
        g = next((g for g in groups if g.part is not None and g.part <= 4 and g.first <= first <= g.last), None)
        if g:
            out[g.first] = f"{out[g.first]}\n{text}" if g.first in out else text
    return out


__all__ = ["Block", "Group", "Image", "PageQuestion", "PageRead", "Question", "custom_groups", "groups", "part_of", "transcripts"]
