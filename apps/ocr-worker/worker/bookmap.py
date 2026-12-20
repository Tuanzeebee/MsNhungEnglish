"""Page map of each uploaded PDF/image: what every page is (questions, transcript, answer grid, divider,
skip) and which Test it belongs to. The model looks at small thumbnails in batches; assign_tests applies the
rules that make its answer trustworthy. Pure apart from client.call."""

from collections import Counter

from worker import llm

ROLES = ("skip", "divider", "questions", "transcript", "solution", "answer_key")
CONTENT = ("questions", "transcript", "solution")  # roles that make a page part of one Test
BATCH = 20  # thumbnails per call (36 timed out in the probe)
ROTATIONS = (0, 90, 180, 270)

PROMPT = (
    "Each image is one page of a scanned TOEIC test book, in order; the text before each image gives its page "
    "number. For every page return its role: skip (cover, introduction or analysis pages, contents, blank page, "
    "blank answer bubble sheet, anything else), divider (a big 'TEST 01' page that opens a test), questions "
    "(the test as students take it: questions or directions of a part, nothing that gives an answer away), "
    "transcript (script of the listening audio, speakers marked M-Cn, W-Br…, also when the questions are printed "
    "again with it, with translations, vocabulary, explanations or the right choice in colour), solution "
    "(explanations or solutions without an audio script), answer_key (a grid of question numbers with answer letters). test_no: the test number printed "
    "on the page, if any. tests: for answer_key pages, every test number whose grid is on the page. rotation: "
    "degrees the page must be turned clockwise to be upright (0, 90, 180 or 270)."
)
SCHEMA = {
    "type": "object",
    "properties": {"pages": {"type": "array", "items": {"type": "object", "properties": {
        "page": {"type": "integer"},
        "role": {"type": "string", "enum": list(ROLES)},
        "test_no": {"type": "integer"},
        "tests": {"type": "array", "items": {"type": "integer"}},
        "rotation": {"type": "integer"},
    }, "required": ["page", "role"]}}},
    "required": ["pages"],
}


def _page(index, got):
    role = got.get("role") if got and got.get("role") in ROLES else "skip"
    test_no = got.get("test_no") if got else None
    return {
        "index": index,
        "role": role,
        "test_no": test_no if isinstance(test_no, int) and test_no > 0 else None,
        "tests": [t for t in (got or {}).get("tests") or [] if isinstance(t, int) and t > 0],
        "rotation": got.get("rotation") if got and got.get("rotation") in ROTATIONS else 0,
    }


def _check(reply):
    if not isinstance(reply, dict) or not isinstance(reply.get("pages"), list):
        raise ValueError(f"page map reply lacks pages: {str(reply)[:200]}")


def map_pages(thumbs, client, notes=None):
    """thumbs: JPEG bytes of every page, in order -> [{index, role, test_no, tests, rotation}]. A batch
    the model cannot answer is skipped (its pages become skip) and noted in notes, if given."""
    out = []
    for start in range(0, len(thumbs), BATCH):
        batch = thumbs[start : start + BATCH]
        parts = [{"text": PROMPT}]
        for k, jpeg in enumerate(batch, 1):
            parts += [{"text": f"page {k}"}, llm.image_part(jpeg)]
        got = {}
        try:
            reply = client.call("map", parts, SCHEMA, check=_check)["pages"]
        except ValueError:
            reply = []
            if notes is not None:
                notes.append(f"AI không xem được trang {start + 1}–{start + len(batch)}; các trang này bị bỏ qua.")
        for p in reply:
            if isinstance(p, dict) and isinstance(p.get("page"), int) and p.get("role") in ROLES:
                got.setdefault(p["page"], p)
        out += [_page(start + k - 1, got.get(k)) for k in range(1, len(batch) + 1)]
    return out


def assign_tests(pages, folder_test, notes=None):
    """Final test_no of each page (None = not part of one Test). A file in a "Test N" folder belongs to N.
    Otherwise a divider sets the current Test until the next one (an unread divider number follows the
    previous divider); before the first divider the number printed on the page counts only if no divider
    contradicts it (the model misreads numbers on other pages more often than on dividers)."""
    dividers = {p["test_no"] for p in pages if p["role"] == "divider" and p.get("test_no")}
    has_dividers = any(p["role"] == "divider" for p in pages)
    out, current, seen_divider = [], None, False
    for p in pages:
        p = {**p, "tests": list(p.get("tests") or [])}
        if p["role"] == "answer_key":
            p["test_no"] = None
            if not p["tests"] and folder_test:
                p["tests"] = [folder_test]
        elif p["role"] == "skip":
            p["test_no"] = None
        elif folder_test:
            p["test_no"] = folder_test
        elif p["role"] == "divider":
            current = p["test_no"] or (current + 1 if current else None)
            p["test_no"], seen_divider = current, True
            if current is None and notes is not None:
                notes.append(f"Trang {p['index'] + 1} mở đầu một Test nhưng không đọc được số Test; "
                             "các trang sau nó tới Test kế tiếp bị bỏ qua.")
        elif seen_divider:
            p["test_no"] = current
        elif has_dividers and p.get("test_no") not in dividers:
            p["test_no"] = None
        out.append(p)
    return out


def settle(files):
    """For files picked one by one (a Reading or Listening upload): -> (files, notes) with the test, its key and its
    audio under one number, whatever their names say. A PDF with dividers of several tests stays as it was mapped; then
    an audio file without a number is dropped with a note, for nothing tells whose it is."""
    docs = [f for f in files if f["kind"] == "doc"]
    pages = [p for f in docs for p in f["pages"]]
    content = [p for p in pages if p["role"] in CONTENT]
    if len({p["test_no"] for p in pages if p["role"] == "divider" and p["test_no"]}) > 1:
        lost = [f for f in files if f["kind"] == "audio" and not f["test_no"]]
        return [f for f in files if f not in lost], [
            f"{f['path']}: file đề có nhiều Test nên không biết audio này của Test nào; cô tải từng Test một." for f in lost]
    notes = []
    printed = Counter(p["test_no"] for p in content if p["test_no"])  # the model misreads the odd number: the majority wins
    keys = {t for p in pages if p["role"] == "answer_key" for t in p["tests"]}
    if not printed and len(keys) > 1:
        notes.append("Bảng đáp án có nhiều Test nhưng file đề không ghi số Test, nên máy không dùng bảng đáp án này.")
    n = printed.most_common(1)[0][0] if printed else keys.pop() if len(keys) == 1 else 1

    def place(p):
        if p["role"] in CONTENT:
            return {**p, "test_no": n}
        if p["role"] == "answer_key":
            return {**p, "tests": [] if notes else p["tests"] or [n]}
        return p

    return [{**f, "test_no": n, **({"pages": [place(p) for p in f["pages"]]} if f["kind"] == "doc" else {})} for f in files], notes


def settle_custom(files):
    """A teacher's own exam is one exam, whatever its pages print: every file, content page and key -> number 1."""
    def place(p):
        return {**p, "test_no": 1} if p["role"] in CONTENT else {**p, "tests": [1]} if p["role"] == "answer_key" else p

    return [{**f, "test_no": 1, **({"pages": [place(p) for p in f["pages"]]} if f["kind"] == "doc" else {})} for f in files], []


def tests_of(files):
    """Tests that get a draft: a "Test N" folder with files, or pages of a whole-book file."""
    found = {f["test_no"] for f in files if f.get("test_no")}
    for f in files:
        found |= {p["test_no"] for p in f.get("pages") or [] if p["role"] in CONTENT and p.get("test_no")}
    return found
