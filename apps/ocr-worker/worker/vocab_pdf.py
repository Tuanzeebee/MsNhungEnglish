"""Reads a vocabulary book PDF (a table: STT, word, meaning, word family, part of speech + IPA, example) into rows
with the AI model, one page per call. Used once by scripts/vocab_pdf.py for a PDF whose text layer lost its Vietnamese
diacritics and IPA symbols; the CSV it writes is proofread by the teacher and pasted into /quan-tri/tu-vung."""

import csv

from worker import llm

# USD per 1M tokens for gpt-5.6-luna (ADR 0003)
PRICE_IN, PRICE_OUT = 0.20, 1.20

FIELDS = ["stt", "word", "meaning", "family", "part_of_speech", "ipa", "example"]
HEADER = ["STT", "Từ", "Nghĩa", "Họ của từ", "Từ loại", "Phiên âm", "Ví dụ"]

PAGE_SCHEMA = {
    "type": "object",
    "required": ["rows"],
    "properties": {
        "rows": {
            "type": "array",
            "items": {
                "type": "object",
                "required": FIELDS,
                "properties": {"stt": {"type": "integer"}, **{f: {"type": "string"} for f in FIELDS[1:]}},
            },
        }
    },
}

PROMPT = """This page is a table from an English vocabulary book for Vietnamese learners. Columns: STT (number),
Word, Nghĩa tiếng Việt (meaning), Họ của từ (word family: related words with their part of speech, IPA and Vietnamese
meaning), Từ loại - phiên âm (part of speech and IPA, e.g. "n. /ˈɡʌvənmənt/"), Ví dụ tiếng Anh (example sentence).

Return one row per numbered word, in the order printed. Copy the text exactly as printed: keep every Vietnamese
diacritic and every IPA symbol. Put the part of speech (e.g. "n.", "adj., n.") in part_of_speech and the IPA with its
slashes in ipa. A cell that wraps onto several lines is one value: join its lines with a space. Leave a cell empty ("")
when the page shows nothing for it. Skip the header row, page numbers and anything that is not a numbered word.
Never translate, correct or invent anything."""


def _check(reply):
    rows = reply.get("rows") if isinstance(reply, dict) else None
    if not isinstance(rows, list) or not all(isinstance(r, dict) and isinstance(r.get("stt"), int) for r in rows):
        raise ValueError("reply has no rows")


def read_page(client, jpeg):
    """The numbered words of one page image."""
    return client.call("vocab_page", [{"text": PROMPT}, llm.image_part(jpeg)], PAGE_SCHEMA, check=_check)["rows"]


def _filled(row):
    return sum(1 for f in FIELDS[1:] if str(row.get(f) or "").strip())


def merge(pages):
    """All pages' rows sorted by STT, one per number (the fuller one wins), and Vietnamese warnings for the gaps
    and duplicates found."""
    by_stt, warnings = {}, []
    for page in pages:
        for r in page:
            n = r["stt"]
            if n in by_stt:
                warnings.append(f"Trùng STT {n}")
                if _filled(r) <= _filled(by_stt[n]):
                    continue
            by_stt[n] = r
    numbers = sorted(by_stt)
    if numbers:
        warnings += [f"Thiếu STT {n}" for n in range(numbers[0], numbers[-1] + 1) if n not in by_stt]
    return [by_stt[n] for n in numbers], warnings


def write_csv(rows, path):
    """UTF-8 with a BOM so Excel opens the Vietnamese text without mojibake."""
    with open(path, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(HEADER)
        for r in rows:
            w.writerow([r["stt"], *(str(r.get(f) or "").strip() for f in FIELDS[1:])])


def cost_usd(tokens):
    return tokens["input"] / 1e6 * PRICE_IN + tokens["output"] / 1e6 * PRICE_OUT
