"""Per-question audio marks from whisper word timestamps. Pure: no audio or model imports.

The ETS narrator says "Number 7." before each Part 1–2 question and "Questions 32 through 34 refer to..."
before each Part 3–4 group; a group's mark starts there and ends where the next found mark starts."""

import re
from dataclasses import dataclass

UNITS = {w: i for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen".split())}
TENS = {w: 10 * (i + 2) for i, w in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split())}


@dataclass
class Word:
    text: str
    start_ms: int
    end_ms: int


def _tokens(words):
    """(token, start_ms): lower case, punctuation dropped, "thirty-two" / "32-34" split."""
    out = []
    for w in words:
        for part in re.split(r"[-–]", w.text.lower()):
            t = re.sub(r"[^a-z0-9]", "", part)
            if t:
                out.append((t, w.start_ms))
    return out


def _number(toks, i):
    """(value, tokens used) for a number at toks[i] ("7", "seven", "thirty two", "one hundred"), else None."""
    t = toks[i][0] if i < len(toks) else ""
    nxt = toks[i + 1][0] if i + 1 < len(toks) else ""
    if t.isdigit():
        return int(t), 1
    if t in UNITS:
        return (UNITS[t] * 100, 2) if nxt == "hundred" else (UNITS[t], 1)
    if t in TENS:
        return (TENS[t] + UNITS[nxt], 2) if nxt in UNITS and 0 < UNITS[nxt] < 10 else (TENS[t], 1)
    return None


def find_markers(words, groups):
    """groups: (first, last) of Part 1–4 in order. Returns ({first: (start_ms, end_ms)}, missing_firsts).
    Marks are searched in order, each after the previous one found, so a later "number 7" never wins."""
    toks = _tokens(words)
    found, missing, pos = [], [], 0
    for first, last in groups:
        keys = ("number",) if first == last else ("questions", "question")
        for i in range(pos, len(toks)):
            if toks[i][0] in keys and (_number(toks, i + 1) or (None,))[0] == first:
                found.append((first, toks[i][1]))
                pos = i + 1
                break
        else:
            missing.append(first)
    end = words[-1].end_ms if words else 0
    marks = {}
    for k, (first, start) in enumerate(found):
        marks[first] = (start, found[k + 1][1] if k + 1 < len(found) else end)
    return marks, missing


def apply_markers(draft, flags, firsts, marks, missing):
    """Writes audio_start_ms/audio_end_ms into draft sections (firsts[i] = first question of section i)
    and adds a missing_audio_mark flag for each listening group without a mark."""
    for si, first in enumerate(firsts):
        section = draft["exam"]["sections"][si]
        if first in marks:
            section["audio_start_ms"], section["audio_end_ms"] = marks[first]
        elif first in missing:
            flags.append({"path": f"sections[{si}]", "kind": "missing_audio_mark",
                          "message": f"Câu {first}: chưa tìm được mốc audio, cô nghe và điền mốc."})
