"""Sorts an uploaded ETS book folder into tests: audio by its Test folder, every PDF/image as a "doc" whose
pages the model maps later (file names are unreliable). Pure: no I/O, no heavy imports."""

import re
import unicodedata

TEST_DIR = re.compile(r"\btest\s*(\d{1,3})\b")
AUDIO_EXT = (".mp3", ".m4a", ".wav")
DOC_EXT = (".pdf", ".jpg", ".jpeg", ".png", ".webp")


def fold(s):
    """NFC, lower case, no Vietnamese diacritics: 'ĐÁP ÁN' -> 'dap an'."""
    s = unicodedata.normalize("NFD", unicodedata.normalize("NFC", s).lower().replace("đ", "d"))
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def is_junk(path):
    p = fold(path)
    name = p.rsplit("/", 1)[-1]
    return "__macosx/" in p or name in (".ds_store", "thumbs.db", "desktop.ini") or name.startswith("._")


def kind_of(name):
    """"audio", "doc" or None, from the file name's extension."""
    name = name.lower()
    if name.endswith(AUDIO_EXT):
        return "audio"
    if name.endswith(DOC_EXT):
        return "doc"
    return None


def useful(name):
    return kind_of(name) is not None


def classify(files):
    """files: [{path, key, size, sha256?}] -> ({test_no: {kind: [file]}}, unrecognized_paths).

    Returned files are copies with "kind" and "test_no" set. Audio must sit in a "Test N" folder; a doc
    outside one (a whole-book PDF) gets test_no 0. A file whose sha256 appears under several tests (the
    book-wide answer keys) is kept once under test_no 0. Mac junk is dropped.
    """
    tests, unrecognized, by_sha = {}, [], {}
    for f in files:
        if is_junk(f["path"]):
            continue
        p = fold(f["path"])
        dirs, _, name = p.rpartition("/")
        m = TEST_DIR.search(dirs) or TEST_DIR.search(name)
        kind = kind_of(name) if f.get("key") else None
        if not kind or (kind == "audio" and not m):
            unrecognized.append(f["path"])
            continue
        test_no = int(m.group(1)) if m else 0
        tests.setdefault(test_no, {})
        sha = f.get("sha256")
        if sha and sha in by_sha:
            first = by_sha[sha]
            if first["test_no"] != test_no and first["test_no"] != 0:
                tests[first["test_no"]][first["kind"]].remove(first)
                first["test_no"] = 0
                tests.setdefault(0, {}).setdefault(first["kind"], []).append(first)
            continue
        item = {**f, "kind": kind, "test_no": test_no}
        if sha:
            by_sha[sha] = item
        tests[test_no].setdefault(kind, []).append(item)
    for groups in tests.values():  # drop kinds emptied by moving a shared file to test 0
        for k in [k for k, v in groups.items() if not v]:
            del groups[k]
    return tests, unrecognized
