"""Page map of each uploaded PDF/image: what every page is (questions, transcript, answer grid, divider,
skip) and which Test it belongs to. Gemini looks at small thumbnails in batches; assign_tests applies the
rules that make its answer trustworthy. Pure apart from client.call."""

from worker import llm

ROLES = ("skip", "divider", "questions", "transcript", "solution", "answer_key")
CONTENT = ("questions", "transcript", "solution")  # roles that make a page part of one Test
BATCH = 20  # thumbnails per call (36 timed out in the probe)
ROTATIONS = (0, 90, 180, 270)

PROMPT = (
    "Each image is one page of a scanned TOEIC test book, in order; the text before each image gives its page "
    "number. For every page return its role: skip (cover, introduction or analysis pages, contents, blank page, "
    "blank answer bubble sheet, anything else), divider (a big 'TEST 01' page that opens a test), questions "
    "(test questions or directions of a part), transcript (script of the listening audio), solution (explanations "
    "or solutions), answer_key (a grid of question numbers with answer letters). test_no: the test number printed "
    "on the page, if any. tests: for answer_key pages, every test number whose grid is on the page. rotation: "
    "degrees the page must be turned clockwise to be upright (0, 90, 180 or 270)."
)
SCHEMA = {
    "type": "object",
    "properties": {"pages": {"type": "array", "items": {"type": "object", "properties": {
        "page": {"type": "integer"},
        "role": {"type": "string", "enum": list(ROLES)},
        "test_no": {"type": "integer", "nullable": True},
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


def map_pages(thumbs, client):
    """thumbs: JPEG bytes of every page, in order -> [{index, role, test_no, tests, rotation}]."""
    out = []
    for start in range(0, len(thumbs), BATCH):
        batch = thumbs[start : start + BATCH]
        parts = [{"text": PROMPT}]
        for k, jpeg in enumerate(batch, 1):
            parts += [{"text": f"page {k}"}, llm.image_part(jpeg)]
        got = {}
        for p in client.call("map", parts, SCHEMA).get("pages", []):
            if isinstance(p.get("page"), int) and p.get("role") in ROLES:
                got.setdefault(p["page"], p)
        out += [_page(start + k - 1, got.get(k)) for k in range(1, len(batch) + 1)]
    return out


def assign_tests(pages, folder_test):
    """Final test_no of each page (None = not part of one Test). A file in a "Test N" folder belongs to N.
    Otherwise a divider sets the current Test until the next one; before the first divider the number
    printed on the page is used (Gemini misreads numbers on other pages more often than on dividers)."""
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
            current, seen_divider = p["test_no"], True
        elif seen_divider:
            p["test_no"] = current
        out.append(p)
    return out


def tests_of(files):
    """Tests that get a draft: a "Test N" folder with files, or pages of a whole-book file."""
    found = {f["test_no"] for f in files if f.get("test_no")}
    for f in files:
        found |= {p["test_no"] for p in f.get("pages") or [] if p["role"] in CONTENT and p.get("test_no")}
    return found
