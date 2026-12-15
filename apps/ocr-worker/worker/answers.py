"""Answer keys from two sources and their merge. Pure: no OCR or image imports."""

import re

from worker.parse import OPTION

TEST_HEADER = re.compile(r"TEST\s*(\d{1,2})\b", re.I)
# One grid cell: a number, "(", a letter, ")". OCR misreads seen in the ETS keys: "(" as "{", "[",
# "|", "/" or a "1" glued to the number ("13(A)" -> "131A)"); a stray digit before the number
# ("84" -> "984"); "%" for 4 and "$" noise in the number; "8" for B, "4" for A, "0" for D.
CELL = re.compile(r"(?<![\d%])([\d%$]{1,4})\s*[(\[{|/]*\s*([A-D048])(?![\d%])")
LETTER = {"0": "D", "4": "A", "8": "B"}
NUMBER_LINE = re.compile(r"^(\d{1,3})(?:[.)]|\s*$|\s+[MW]-)")
BOLD_RATIO = 1.2  # the bold option's ink must beat the next one by this factor


def _clean(raw):
    return raw.replace("%", "4").replace("$", "")


def _readings(raw):
    """Numbers a misread cell number may stand for, the literal one first."""
    s = _clean(raw)
    out = [int(s)] if s else []
    if len(s) > 1:
        out += [int(s[:-1])] if s.endswith("1") else []
        out += [int(s[1:])]
    return [n for n in out if 1 <= n <= 200]


def _dropped_digit(raw, n):
    """raw is n with one digit lost ("11" for 111)."""
    s, t = _clean(raw), str(n)
    return len(t) == len(s) + 1 and any(t[:k] + t[k + 1 :] == s for k in range(len(t)))


def parse_key_grid(text):
    """{test_no: {question: letter}} from an OCR'd answer-key grid ("1 (D) 2 (C) ..." under "TEST N").
    Cells run in order: a misread cell becomes the expected number (previous + 1) only when one of its
    readings is that number and the next cell confirms it, so one bad cell never shifts the rest."""
    keys = {}
    parts = TEST_HEADER.split(text)
    for i in range(1, len(parts) - 1, 2):
        grid = keys.setdefault(int(parts[i]), {})
        cells = [(m.group(1), _readings(m.group(1)), m.group(2)) for m in CELL.finditer(parts[i + 1])]
        prev = None
        for k, (raw, readings, letter) in enumerate(cells):
            nxt = next((c[1][0] for c in cells[k + 1 :] if c[1]), None)
            exp = prev + 1 if prev is not None else None
            n = readings[0] if readings else None
            if exp is not None and n != exp and nxt == exp + 1 and (exp in readings or _dropped_digit(raw, exp)):
                n = exp
            if n is None:
                continue
            grid.setdefault(n, LETTER.get(letter, letter))
            prev = n
    return keys


def answers_from_marks(lines):
    """{question: letter} from solution/transcript pages where the correct option is printed in red
    or in bold. Lines must be in reading order; an option belongs to the nearest number above it."""
    votes = {}  # n -> {letter: (red, ink)}
    current = None
    for line in lines:
        text = line.text.strip()
        m = NUMBER_LINE.match(text)
        if m and 1 <= int(m.group(1)) <= 200:
            current = int(m.group(1))
            continue
        m = OPTION.match(text)
        if m and current is not None:
            letter = (m.group(1) or m.group(2)).upper()
            red, ink = votes.setdefault(current, {}).get(letter, (False, 0.0))
            votes[current][letter] = (red or line.red, max(ink, line.ink))
    out = {}
    for n, opts in votes.items():
        reds = [k for k, (red, _) in opts.items() if red]
        if len(reds) == 1:
            out[n] = reds[0]
            continue
        if reds or len(opts) < 3:
            continue
        ranked = sorted(opts.items(), key=lambda kv: kv[1][1], reverse=True)
        if ranked[0][1][1] >= BOLD_RATIO * ranked[1][1][1] > 0:
            out[n] = ranked[0][0]
    return out


def merge_answers(key, red, numbers):
    """Both sources agree, or only one has it → accepted (one source is flagged, unless the key grid
    is complete: all 200 cells read with no conflicting re-read). On disagreement the answer-key grid
    wins and the question is flagged. Flags carry the question number."""
    answers, flags = {}, []
    key_complete = all(n in key for n in range(1, 201))
    for n in numbers:
        k, r = key.get(n), red.get(n)
        if k and r:
            answers[n] = k
            if k != r:
                flags.append({"number": n, "kind": "answer_mismatch", "message": f"Đáp án lệch: bảng đáp án {k}, lời giải {r}. Đang dùng {k}."})
        elif k or r:
            answers[n] = k or r
            if not (k and key_complete):
                flags.append({"number": n, "kind": "low_conf", "message": "Đáp án chỉ có 1 nguồn"})
        else:
            flags.append({"number": n, "kind": "answer_missing", "message": "Không tìm thấy đáp án"})
    return answers, flags
