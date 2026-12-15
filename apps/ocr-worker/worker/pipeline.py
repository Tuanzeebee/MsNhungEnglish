"""One test of an ETS book → exam draft. I/O is passed in so scripts/accuracy.py can run it on a
local folder without the database or S3. Docker-only (heavy imports)."""

import logging
from dataclasses import dataclass, field

import cv2
import numpy as np

from worker import crops, ocr, pages
from worker.answers import answers_from_marks, merge_answers, parse_key_grid
from worker.draft import Crop, build_draft
from worker.markers import apply_markers, find_markers
from worker.parse import order_lines, parse_questions, part1_pages, split_transcript

log = logging.getLogger("ocr-worker")
KEY_DPI = 300
# Files each test needs; shared answer keys live under test_no 0 ("chung cho cả sách").
REQUIRED = {
    "exam_pdf": "Thiếu file đề (ĐỀ.pdf).",
    "audio": "Thiếu file audio (.mp3).",
    "key_listening": "Thiếu đáp án Listening.",
    "key_reading": "Thiếu đáp án Reading.",
}
SOURCE_KINDS = ("transcript", "solution_lc", "solution_rc")  # second answer source (red / bold)


@dataclass
class Stats:
    key: dict = field(default_factory=dict)
    marks: dict = field(default_factory=dict)
    answers: dict = field(default_factory=dict)
    marks_found: int = 0  # audio marks


def missing_messages(files):
    return [msg for kind, msg in REQUIRED.items() if kind not in files]


def run(test_no, book_title, files, read, store, audio_url, progress=lambda pct: None, transcribe=None):
    """files: {kind: [file]} for this test (shared files included); read(file) -> bytes;
    store(name, jpeg_bytes) -> (key, public_url); audio_url: public URL of the test audio or None;
    transcribe(mp3_bytes, heartbeat) -> [markers.Word], or None to skip audio marks.
    Returns (draft, flags, stats)."""
    blobs = {id(f): read(f) for kind, fs in files.items() if kind != "audio" for f in fs}
    total = sum(pages.page_count(blobs[id(f)], f["path"]) for kind, fs in files.items() if kind != "audio" for f in fs) or 1
    done = [0]

    def tick():
        done[0] += 1
        progress(min(99, done[0] * 100 // total))

    stats = Stats()
    # 1. Answer-key grids (both tables of a page are read apart: left and right half). A cell read
    # twice with different letters is dropped, so the grid no longer counts as complete.
    key_conflicts = set()
    for f in files.get("key_listening", []) + files.get("key_reading", []):
        for img in pages.render_pages(blobs[id(f)], f["path"], dpi=KEY_DPI):
            w = img.shape[1]
            for half in (img[:, : w // 2], img[:, w // 2 :]):
                for n, letter in parse_key_grid(ocr.ocr_text(np.ascontiguousarray(half))).get(test_no, {}).items():
                    if stats.key.get(n, letter) != letter:
                        key_conflicts.add(n)
                    stats.key.setdefault(n, letter)
            tick()
    for n in key_conflicts:
        stats.key.pop(n, None)

    # 2. Second source: red/bold options in transcripts and solutions (file names are unreliable).
    transcript_lines, transcript_width, conflicts = [], 0, set()
    src_page = 0  # one page counter across all source files
    for kind in SOURCE_KINDS:
        for f in files.get(kind, []):
            lines, width = [], 0
            for img in pages.render_pages(blobs[id(f)], f["path"]):
                lines += ocr.ocr_lines(img, src_page, lang="eng+kor")
                width = img.shape[1]
                src_page += 1
                tick()
            ordered = order_lines(lines, width) if lines else []
            for n, letter in answers_from_marks(ordered).items():
                if stats.marks.get(n, letter) != letter:
                    conflicts.add(n)
                stats.marks.setdefault(n, letter)
            if kind == "transcript":
                transcript_lines += ordered
                transcript_width = width
    for n in conflicts:
        stats.marks.pop(n, None)

    # 3. The test book: page images (kept as JPEG for the review screen), OCR lines, photos.
    page_keys, page_imgs, sizes, all_lines, photos = {}, {}, {}, [], {}
    width = 0
    for f in files.get("exam_pdf", []):
        for img in pages.render_pages(blobs[id(f)], f["path"]):
            pid = len(page_imgs)
            data = pages.jpeg(img)
            page_keys[pid], _ = store(f"pages/{test_no}-{pid}.jpg", data)
            page_imgs[pid] = data
            sizes[pid] = (img.shape[1], img.shape[0])
            width = img.shape[1]
            lines = ocr.ocr_lines(img, pid)
            all_lines += lines
            photos[pid] = crops.photo_boxes(img, lines, pid)
            tick()

    if all_lines:
        groups = parse_questions(all_lines, width)
    else:  # no test book: listening questions come from the transcript, reading is missing
        groups = [g for g in parse_questions(transcript_lines, transcript_width) if g.part and g.part <= 4] if transcript_lines else []

    numbers = sorted(q.number for g in groups for q in g.questions)
    answers, answer_flags = merge_answers(stats.key, stats.marks, numbers)
    stats.answers = answers

    # 4. Crops: Part 1 photos, Part 3/4 graphics, Part 6/7 passage images.
    media = {}
    n_crop = 0
    # Part 1 photos in reading order are questions 1-6; any other count is left to the teacher.
    part1 = [b for p in part1_pages(all_lines) for b in sorted(photos.get(p, []), key=lambda b: (b.y, b.x))]
    part1 = dict(zip(range(1, 7), part1)) if len(part1) == 6 else {}
    for g in groups if all_lines else []:  # crops come from test-book pages only, never the transcript
        boxes = []
        if g.part == 1 and g.first in part1:
            boxes = [(part1[g.first], "photo")]
        elif g.part in (3, 4) and any("graphic" in q.prompt.lower() for q in g.questions):
            real = [x for x in g.passage_lines if len(x.text) >= 4]
            boxes = [(b, "photo") for b in crops.lines_boxes(real, sizes)] if real else []
        elif g.part in (6, 7) and g.passage_lines:
            boxes = [(b, "passage") for b in crops.lines_boxes(g.passage_lines, sizes)]
        for b, kind in boxes:
            img = cv2.cvtColor(cv2.imdecode(np.frombuffer(page_imgs[b.page], np.uint8), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
            n_crop += 1
            _, url = store(f"crops/{test_no}-{n_crop}.jpg", pages.jpeg(crops.crop(img, b), quality=90))
            media.setdefault(g.first, []).append(Crop(url=url, page_key=page_keys[b.page], box=b, kind=kind))

    firsts = [g.first for g in groups if g.part and g.part <= 4]
    transcripts = split_transcript(transcript_lines, firsts) if transcript_lines else {}
    missing = missing_messages(files)
    if not all_lines:
        missing.append("Thiếu file đề Reading: phần Reading (câu 101–200) cần nhập tay.")
    draft, flags = build_draft(
        test_no=test_no, book_title=book_title, groups=groups, answers=answers, media=media,
        transcripts=transcripts, audio_url=audio_url, missing=missing, answer_flags=answer_flags, page_keys=page_keys,
    )

    # 5. Audio marks for Part 1–4 from the narrator's "Number 7." / "Questions 32 through 34".
    listening = [(g.first, g.last) for g in groups if g.part and g.part <= 4]
    if transcribe and listening and files.get("audio"):
        try:
            words = transcribe(read(files["audio"][0]), lambda: progress(min(99, done[0] * 100 // total)))
        except Exception:  # undecodable audio must not lose the OCR work: every group is flagged instead
            log.exception("test %s: audio transcription failed", test_no)
            words = []
        marks, missing_marks = find_markers(words, listening)
        apply_markers(draft, flags, [g.first for g in groups], marks, missing_marks)
        stats.marks_found = len(marks)
    return draft, flags, stats

