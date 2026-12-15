"""Turns OCR lines of a TOEIC test book into question groups. Pure: no OCR or image imports."""

import re
from dataclasses import dataclass, field


@dataclass
class Line:
    text: str
    conf: float
    x: int
    y: int
    w: int
    h: int
    page: int
    red: bool = False  # mostly red ink (answers printed in red in the Korean transcripts)
    ink: float = 0.0  # ink density of the "(X)" prefix (bold = correct answer in Zenlish solutions)


@dataclass
class Box:
    page: int
    x: int
    y: int
    w: int
    h: int


@dataclass
class ParsedQuestion:
    number: int
    prompt: str
    options: list[str]
    min_conf: float
    lines: list[Line]
    guessed: bool = False  # the printed number was unreadable; the parser assumed it from its neighbours


@dataclass
class Group:
    part: int | None
    first: int
    last: int
    header: str
    passage_lines: list[Line]
    questions: list[ParsedQuestion] = field(default_factory=list)


PART = re.compile(r"^PART\s*([1-7])\b", re.I)
HEADER = re.compile(r"^Questions?\s+(\d{1,3})\s*[-–—~]\s*(\d{1,3})\b", re.I)
QUESTION = re.compile(r"^(\d{1,4})\s*[.,:]\s*(.*)$")
# a question number OCR misread ("TA." for 71., "411." for 111.): the next number is assumed
GARBLED = re.compile(
    r"^(?:(?=\S*[A-Z|]|\d{3}\W)[0-9A-Z|]{2,4}[.,:]\s+([A-Z(“\"].*)"
    r"|\S{1,5}\s+((?:What|Where|Who|Why|When|Which|How|According|Look|Based|In which)\b.*))$"
)
BARE_NUMBER = re.compile(r"^(\d{1,3})(?:\s+([MW]-[A-Za-z]{2}\b.*))?$")  # transcripts: "32" or "1 M-Au"
OPTION = re.compile(r"^(?:[(\[{]([A-Da-d])|([A-D]))[)\]}]\s*(.*)$")  # "(a)" too, misread
INLINE_OPTION = re.compile(r"[(\[{]([A-D])[)\]}]")
SPEAKER = re.compile(r"^[MW]-[A-Za-z]{2}\b")
SKIP = re.compile(r"^(Directions\b|LISTENING TEST|READING TEST)", re.I)
NOISE = re.compile(
    r"GO ON TO THE NEXT PAGE|This is the end of the|^Stop!|^TEST\s*\d+(\s+\d+)?$|^[\W_]*$", re.I
)

LOOKAHEAD = 8  # a question needs its "(A)" within this many lines (prompt + quoted sentence)
JUMP = 15  # a numbered line may skip this many questions (missed by OCR) when options follow it
PART_START = {1: 1, 2: 7, 3: 32, 4: 71, 5: 101, 6: 131, 7: 147}


def part_of(n):
    """TOEIC part from the question number."""
    for last, part in ((6, 1), (31, 2), (70, 3), (100, 4), (130, 5), (146, 6), (200, 7)):
        if n <= last:
            return part
    return None


def _gutter(lines, page_width):
    """x where the right column starts (scans are shifted, so the page middle is not the gutter):
    the leftmost question or option start in the middle of the page with another one near it."""
    xs = sorted(
        x.x for x in lines
        if 0.3 * page_width < x.x < 0.7 * page_width and (QUESTION.match(x.text) or OPTION.match(x.text))
    )
    for x in xs:
        if sum(1 for y in xs if x <= y <= x + 80) >= 2:
            return x - 15
    return page_width / 2


def order_lines(lines, page_width):
    """Reading order per page: top to bottom by bands; full-width lines read in place, and inside a
    two-column band the whole left column comes before the right one."""
    out = []
    for page in sorted({x.page for x in lines}):
        on_page = sorted((x for x in lines if x.page == page), key=lambda x: (x.y, x.x))
        mid = _gutter(on_page, page_width)
        band = []

        def flush():
            out.extend(sorted((x for x in band if x.x < mid), key=lambda x: (x.y, x.x)))
            out.extend(sorted((x for x in band if x.x >= mid), key=lambda x: (x.y, x.x)))
            band.clear()

        for line in on_page:
            if line.x < mid and line.x + line.w > mid + 30:
                flush()
                out.append(line)
            else:
                band.append(line)
        flush()
    return out


def _is_option(text):
    return bool(OPTION.match(text))


def _split_options(text):
    """'(A) $10 (B) $18' -> [('A', '$10'), ('B', '$18')]."""
    marks = list(INLINE_OPTION.finditer(text))
    if not marks or marks[0].start() > 1:
        m = OPTION.match(text)
        return [((m.group(1) or m.group(2)).upper(), m.group(3).strip())] if m else []
    return [(m.group(1), text[m.end() : nxt.start() if nxt else len(text)].strip()) for m, nxt in zip(marks, marks[1:] + [None])]


class _Builder:
    def __init__(self, number, rest, line):
        self.number = number
        self.prompt = []
        self.options = []  # [letter, text]
        self.lines = [line]
        self.open = None  # ("prompt"|"opt", x, last_line)
        self.guessed = False
        if rest and _is_option(rest):
            self.add_options(rest, line)
        else:
            if rest:
                self.prompt.append(rest)
            self.open = ("prompt", line.x, line)

    def add_options(self, text, line):
        for letter, body in _split_options(text):
            self.options.append([letter, body])
        self.lines.append(line) if line not in self.lines else None
        self.open = ("opt", line.x, line)

    def continues(self, line):
        if not self.open:
            return False
        _, x, last = self.open
        return line.page == last.page and 0 <= line.y - last.y <= 2.2 * max(last.h, 1) and line.x >= x - 25

    def append(self, line):
        kind, x, _ = self.open
        if kind == "prompt":
            self.prompt.append(line.text)
        else:
            self.options[-1][1] = (self.options[-1][1] + " " + line.text).strip()
        self.lines.append(line)
        self.open = (kind, x, line)

    def _slots(self):
        """Texts in their letter's slot ("" where OCR missed a letter), so the key letter points at the
        right text. Letters out of order (OCR noise) keep the reading order."""
        idx = ["ABCD".find(letter) for letter, _ in self.options]
        if any(i < 0 for i in idx) or idx != sorted(set(idx)):
            return [t for _, t in self.options]
        slots = [""] * (idx[-1] + 1 if idx else 0)
        for i, (_, t) in zip(idx, self.options):
            slots[i] = t
        return slots

    def build(self):
        return ParsedQuestion(
            number=self.number,
            prompt=" ".join(self.prompt).strip(),
            options=self._slots(),
            min_conf=min(x.conf for x in self.lines),
            lines=self.lines,
            guessed=self.guessed,
        )


def _question_start(lines, i):
    """(number, rest) when lines[i] opens a question, by its text alone."""
    text = lines[i].text
    m = QUESTION.match(text)
    if m:
        return int(m.group(1)), m.group(2).strip()
    m = BARE_NUMBER.match(text)
    if m:
        return int(m.group(1)), ""
    return None


def _next_letter(builder, text):
    """An option line continues the question only if its letter moves forward: a new "(A)" belongs
    to a question whose number was missed."""
    return "ABCD".index(_split_options(text)[0][0]) >= len(builder.options)


def _number_ahead(lines, i):
    """Number of the next numbered line, if any within 30 lines."""
    for x in lines[i + 1 : i + 31]:
        m = QUESTION.match(x.text)
        if m:
            return int(m.group(1))
    return None


def _has_options_ahead(lines, i, rest, n):
    if rest and _is_option(rest):
        return True
    if part_of(n) in (1, 2):
        return True  # Part 1/2 print no options in the test book
    if part_of(n) == 6 and rest:
        return False  # blank markers inside a Part 6 passage ("131. starting next week...")
    reach = 1 if part_of(n) == 6 else LOOKAHEAD
    ahead = [x for x in lines[i + 1 : i + 1 + reach] if not NOISE.search(x.text)]
    if BARE_NUMBER.match(lines[i].text):  # a bare number may be a page number: its options sit under it
        ahead = [x for x in ahead if x.page == lines[i].page and x.y > lines[i].y]
    return any(_is_option(x.text) for x in ahead)


def parse_questions(lines, page_width):
    lines = [x for x in order_lines(lines, page_width) if not NOISE.search(x.text.strip())]
    headers = []  # {first, last, header, passage_lines}
    collecting = None  # header whose passage is being read
    skipping = False
    builders = []
    current = None
    last_n = 0
    loose = []
    loose_before = {}

    for i, line in enumerate(lines):
        text = line.text.strip()
        m = PART.match(text)
        if m:
            skipping, current, collecting = True, None, None
            last_n = max(last_n, PART_START[int(m.group(1))] - 1)
            continue
        m = HEADER.match(text)
        if m:
            first, last = int(m.group(1)), int(m.group(2))
            if first <= last <= first + 6 and first > last_n:
                collecting = {"first": first, "last": last, "header": text, "passage_lines": []}
                headers.append(collecting)
                skipping, current = False, None
                continue
        start = _question_start(lines, i)
        in_order = guessed = False
        if start:
            n, rest = start
            in_header = collecting is not None and collecting["first"] <= n <= collecting["last"]
            near = n <= last_n + 3 or (n <= last_n + JUMP and QUESTION.match(text))
            in_order = n > last_n and (in_header or last_n == 0 or near) and 1 <= n <= 200
        if last_n and part_of(last_n + 1) in (3, 4, 5, 6, 7) and (not in_order or n != last_n + 1):
            # a misread number: "TA." or "(45 Where", or a wrong digit when the next one fits ("94." between 90 and 92)
            g = GARBLED.match(text)
            q = QUESTION.match(text)
            if _is_option(text):
                g = q = None
            if g and _number_ahead(lines, i) == last_n + 1:
                g = None  # the real number follows: this is passage text ("PS. We publish ...")
            if (g and not in_order) or (q and _number_ahead(lines, i) == last_n + 2):
                n, rest, in_order = last_n + 1, (g.group(1) or g.group(2)) if g and not q else q.group(2).strip(), True
                # "452." read for 152 (or "M54." for 154) with 153 next: the last two digits of this number
                # and of the next one confirm it, so "451." then "452." confirm each other
                digits = re.sub(r"\D", "", q.group(1) if q else text.split()[0])
                ahead = _number_ahead(lines, i)
                guessed = not (
                    len(digits) >= 2 and digits[-2:] == f"{n:02d}"[-2:] and ahead is not None and ahead % 100 == (n + 1) % 100
                )
        if in_order and _has_options_ahead(lines, i, rest, n):
            current = _Builder(n, rest, line)
            current.guessed = guessed
            builders.append(current)
            loose_before[n] = loose
            loose = []
            last_n, skipping, collecting = n, False, None
            continue
        if skipping:
            continue
        if collecting is not None:
            collecting["passage_lines"].append(line)
            continue
        if current and _is_option(text) and _next_letter(current, text):
            current.add_options(text, line)
            continue
        if current and not _is_option(text) and current.continues(line):
            current.append(line)
            continue
        loose.append(line)
        if current:
            current.open = None

    questions = [b.build() for b in builders]
    if any(PART.match(x.text.strip()) and PART.match(x.text.strip()).group(1) == "1" for x in lines):
        # Part 1 prints only photos: its questions have no text to read, the photos stand for them
        got = {q.number for q in questions}
        questions = [ParsedQuestion(n, "", [], 100.0, []) for n in range(1, 7) if n not in got] + questions
    return _group(questions, headers, loose_before)


def part1_pages(lines):
    """Pages with the Part 1 photos: after the "PART 1" page (its photo is the example), before "PART 2"."""
    at = {}
    for x in lines:
        m = PART.match(x.text.strip())
        if m:
            at.setdefault(int(m.group(1)), x.page)
    if 1 not in at or 2 not in at:
        return []
    return list(range(at[1] + 1, at[2]))


def _group(questions, headers, loose_before):
    groups = {}
    order = []
    prev_key = None
    for q in questions:
        h = next((h for h in headers if h["first"] <= q.number <= h["last"]), None)
        part = part_of(q.number)
        if h:
            key = ("h", h["first"])
        elif part in (1, 2):
            key = ("q", q.number)
        elif part == 5:
            key = ("p5", 101)
        elif part in (3, 4):
            base = 32 if part == 3 else 71
            key = ("t", base + 3 * ((q.number - base) // 3))
        elif part == 6:
            key = ("t", 131 + 4 * ((q.number - 131) // 4))
        else:  # Part 7 question whose header was not read: keep it with the previous group
            key = prev_key if prev_key and prev_key[0] == "h" else ("q", q.number)
        if key not in groups:
            passage = h["passage_lines"] if h else (loose_before.get(q.number, []) if part in (3, 4) else [])
            groups[key] = Group(
                part=part,
                first=h["first"] if h else q.number,
                last=h["last"] if h else q.number,
                header=h["header"] if h else "",
                passage_lines=passage,
            )
            order.append(key)
        g = groups[key]
        g.questions.append(q)
        g.last = max(g.last, q.number)
        prev_key = key
    return [groups[k] for k in order]


def split_transcript(lines, firsts):
    """{first question of a listening group: its transcript}. A block opens at a line "N", "N M-Au",
    "N-M" or "Questions N-M" with N in firsts."""
    wanted = set(firsts)
    blocks, cur = {}, None
    for line in lines:
        text = line.text.strip()
        m = re.match(r"^(?:Questions?\s+)?(\d{1,3})(\s*[-–]\s*\d{1,3})?(?:\s+(.*))?$", text)
        if m and int(m.group(1)) in wanted and (m.group(2) or not m.group(3) or SPEAKER.match(m.group(3))):
            cur = int(m.group(1))
            blocks.setdefault(cur, [])
            if m.group(3) and SPEAKER.match(m.group(3)):
                blocks[cur].append(m.group(3))
            continue
        if cur is not None and not NOISE.search(text):
            blocks[cur].append(text)
    return {n: "\n".join(v) for n, v in blocks.items()}
