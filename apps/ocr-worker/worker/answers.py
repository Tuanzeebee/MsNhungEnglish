"""Answer keys from two sources and their merge. Pure: no OCR or image imports."""

import re

from worker.parse import OPTION

TEST_HEADER = re.compile(r"TEST\s*(\d{1,2})\b", re.I)
CELL = re.compile(r"(?<!\d)(\d{1,3})(?!\d)\s*\(?\s*([A-D0])")
NUMBER_LINE = re.compile(r"^(\d{1,3})(?:[.)]|\s*$|\s+[MW]-)")
BOLD_RATIO = 1.2  # the bold option's ink must beat the next one by this factor


def parse_key_grid(text):
    """{test_no: {question: letter}} from an OCR'd answer-key grid ("1 (D) 2 (C) ..." under "TEST N")."""
    keys = {}
    parts = TEST_HEADER.split(text)
    for i in range(1, len(parts) - 1, 2):
        grid = keys.setdefault(int(parts[i]), {})
        for m in CELL.finditer(parts[i + 1]):
            n, letter = int(m.group(1)), m.group(2)
            if 1 <= n <= 200 and n not in grid:
                grid[n] = "D" if letter == "0" else letter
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
