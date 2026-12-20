"""ETS book → page map (book job) and one test → exam draft (draft job), read by the AI model. I/O is passed in
so scripts/accuracy.py can run it on a local folder without the database or S3. Docker-only (OpenCV)."""

import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field

import cv2
import numpy as np

from worker import assemble, bookmap, crops, llm, pages, reader
from worker.answers import merge_answers
from worker.draft import HALVES, build_draft
from worker.markers import apply_markers, find_markers

log = logging.getLogger("ocr-worker")
NO_KEY = "Không tìm thấy bảng đáp án của Test {}."  # dropped once the AI has solved the test
NO_KEY_CUSTOM = "Không tìm thấy trang đáp án trong các file đã tải lên."  # a teacher's own exam has no Test number
SOURCES = ("transcript", "solution")  # second answer source: answers marked on these pages


@dataclass
class Stats:
    key: dict = field(default_factory=dict)
    marks: dict = field(default_factory=dict)
    answers: dict = field(default_factory=dict)
    marks_found: int = 0  # audio marks
    heard: dict = field(default_factory=dict)  # {section index: what whisper heard}, to solve questions without a key
    notes: list = field(default_factory=list)  # for the teacher, nothing to fix


@dataclass
class Job:
    role: str
    file: dict
    index: int  # page index in its file
    jpeg: bytes
    size: tuple  # (width, height)
    from_book: bool  # a whole-book file's page (not a key): read only for what the Test folder lacks
    key: str | None = None  # stored page scan (question pages that were read)


def map_book(files, read, client, heartbeat=lambda: None, notes=None):
    """Adds "pages" (bookmap.assign_tests result) to every doc that has none yet; returns the files.
    Pages it could not place are described in notes ("<path>: <message>"), if given."""
    out = []
    for f in files:
        if f.get("kind") == "doc" and "pages" not in f:
            thumbs = [pages.thumbnail(img) for _, img in pages.render_pages(read(f), f["path"], dpi=pages.THUMB_DPI)]
            mine = []
            f = {**f, "pages": bookmap.assign_tests(bookmap.map_pages(thumbs, client, mine), f.get("test_no") or 0, mine)}
            if notes is not None:
                notes += [f"{f['path']}: {n}" for n in mine]
            heartbeat()
        out.append(f)
    return out


def _wanted(f, test_no):
    """{page index: page entry} of one doc's pages that belong to this test."""
    return {
        p["index"]: p for p in f.get("pages") or []
        if (p["role"] == "answer_key" and test_no in p["tests"])
        or (p["role"] in ("questions",) + SOURCES and p.get("test_no") == test_no)
    }


def _merge(into, found, conflicts):
    for n, letter in found.items():
        if into.get(n, letter) != letter:
            conflicts.add(n)
        into.setdefault(n, letter)


def _image(jpeg):
    return cv2.cvtColor(cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)


def _read(job, pid, test_no, client, source="toeic"):
    if job.role == "questions":
        img = _image(job.jpeg)
        return reader.read_questions(job.jpeg, pid, job.size, client, lambda box: crops.snap(img, box), source)
    if job.role == "answer_key":
        return reader.read_key(job.jpeg, test_no, client)
    return reader.read_transcript(job.jpeg, client)


def run(test_no, book_title, files, read, store, audio_url, client, progress=lambda pct: None, transcribe=None, half=None):
    """files: this test's files (shared test-0 files included), docs carrying "pages"; read(file) -> bytes;
    store(name, jpeg) -> (key, public_url); transcribe(mp3, heartbeat) -> [markers.Word] or None;
    half: "reading" / "listening" when only that half is wanted (reading by itself when there is no audio);
    "custom" for a teacher's own exam: every question it prints, no TOEIC parts, no audio.
    Returns (draft, flags, stats). Raises llm.QuotaExhausted / CallCapReached: whatever was read is cached."""
    jobs = []
    for f in files:
        wanted = _wanted(f, test_no) if f.get("kind") == "doc" else {}
        if not wanted:
            continue
        for index, img in pages.render_pages(read(f), f["path"], only=set(wanted)):
            p = wanted[index]
            img = pages.fit(pages.rotate(img, p.get("rotation", 0)))
            from_book = p["role"] != "answer_key" and f.get("test_no") != test_no
            jobs.append(Job(p["role"], f, index, pages.jpeg(img), (img.shape[1], img.shape[0]), from_book))

    results, missing = {}, []
    custom = half == "custom"
    audio = [] if custom else [f for f in files if f.get("kind") == "audio"]
    first, last, _ = HALVES["reading" if custom else half or (None if audio else "reading")]  # no audio: reading only
    printed = set(range(max(32, first), last + 1))  # only steers reading a whole book's copy, which custom has none of

    def read_all(pids):
        with ThreadPoolExecutor(llm.concurrency()) as pool:
            futures = {pool.submit(_read, jobs[pid], pid, test_no, client, "custom" if custom else "toeic"): pid for pid in pids}
            for fut in as_completed(futures):
                pid = futures[fut]
                try:
                    results[pid] = fut.result()
                except ValueError:  # an unusable reply for one page: the rest of the test still counts
                    job = jobs[pid]
                    log.exception("test %s: page %s of %s unreadable", test_no, job.index + 1, job.file["path"])
                    missing.append(f"AI không đọc được trang {job.index + 1} của {job.file['path']}; cô nhập tay phần này.")
                except Exception:  # quota, call cap, network: stop the whole test (the cache keeps what was read)
                    for other in futures:
                        other.cancel()
                    raise
                progress(min(95, len(results) * 95 // max(1, len(jobs))))

    # The Test folder's own pages first; the whole book's copy only for what they lack: questions when a
    # printed one is still missing, transcripts/solutions when the folder has none.
    read_all([pid for pid, job in enumerate(jobs) if not job.from_book])
    found = {q.number for pid, got in results.items() if jobs[pid].role == "questions" for q in got[0] if q.options}
    has_sources = any(job.role in SOURCES and not job.from_book for job in jobs)
    read_all([pid for pid, job in enumerate(jobs) if job.from_book and (
        (job.role == "questions" and not printed <= found) or (job.role in SOURCES and not has_sources))])
    for pid, job in enumerate(jobs):
        if job.role == "questions" and pid in results:
            job.key = store(f"pages/{test_no}-{pid}.jpg", job.jpeg)[0]

    stats = Stats()
    key_conflicts, mark_conflicts, reads, segments = set(), set(), [], []
    for pid, job in enumerate(jobs):
        got = results.get(pid)
        if got is None:
            continue
        if job.role == "answer_key":
            _merge(stats.key, got, key_conflicts)
        elif job.role == "questions":
            reads.append(assemble.PageRead(job.key, 1 if job.from_book else 0, *got))
        else:
            segments += got[0] if job.role == "transcript" else []
            _merge(stats.marks, got[1], mark_conflicts)
    for n in key_conflicts:
        stats.key.pop(n, None)
    for n in mark_conflicts:
        stats.marks.pop(n, None)

    if not half and not audio and any(q.number > 100 for r in reads for q in r.questions):
        half = "reading"
        stats.notes.append("Sách không có file audio nên đề chỉ gồm phần Reading (câu 101–200). Muốn có Listening, hãy tải lại sách kèm file audio.")
    if not custom:
        first, last, _ = HALVES[half]
        for r in reads:
            r.questions = [q for q in r.questions if first <= q.number <= last]
            r.blocks = [b for b in r.blocks if b.first <= last and b.last >= first]
    if custom:  # exercises that each start again at 1: only one of each number is kept, so the teacher is told
        pages_of = {}
        for i, r in enumerate(reads):
            for q in r.questions:
                if q.options:
                    pages_of.setdefault(q.number, set()).add(i)
        twice = sorted(n for n, where in pages_of.items() if len(where) > 1)
        if twice:
            missing.append(f"Câu {', '.join(map(str, twice))} có ở hai chỗ trong file đề nên máy chỉ giữ một lần; "
                           "cô xem lại và thêm phần còn thiếu.")
    groups = assemble.custom_groups(reads) if custom else assemble.groups(reads)
    numbers = sorted(q.number for g in groups for q in g.questions)
    stats.answers, answer_flags = merge_answers(stats.key, stats.marks, numbers)

    page_jpeg = {job.key: job.jpeg for job in jobs if job.key}
    n_crop = 0
    for g in groups:
        for image in g.images:
            n_crop += 1
            _, image.url = store(f"crops/{test_no}-{n_crop}.jpg", pages.jpeg(crops.crop(_image(page_jpeg[image.page_key]), image.box), quality=90))

    if not audio and half not in ("reading", "custom"):
        missing.insert(0, "Thiếu file audio (.mp3).")
    if not reads:
        missing.append("Không tìm thấy trang đề nào trong các file đã tải lên." if custom
                       else f"Không tìm thấy trang đề của Test {test_no} trong các file đã tải lên.")
    elif custom:
        pass  # any numbers will do: no TOEIC part can be missing
    elif half == "listening" and not numbers:
        missing.append("Không tìm thấy câu Listening (câu 1–100) trong file đề.")
    elif half != "listening" and not any(n > 100 for n in numbers):
        missing.append("Thiếu đề Reading: phần Reading (câu 101–200) cần nhập tay.")
    if not any(job.role == "answer_key" for job in jobs):
        missing.append(NO_KEY_CUSTOM if custom else NO_KEY.format(test_no))
    draft, flags = build_draft(
        test_no=test_no, book_title=book_title, groups=groups, answers=stats.answers,
        transcripts=assemble.transcripts(segments, groups), audio_url=audio_url, missing=missing,
        answer_flags=answer_flags, pages=[job.key for job in jobs if job.key], half=half,
    )

    # Audio marks for Part 1–4 from the narrator's "Number 7." / "Questions 32 through 34".
    listening = [(g.first, g.last) for g in groups if g.part is not None and g.part <= 4]
    if transcribe and listening and audio:
        try:
            words = transcribe(read(audio[0]), lambda: progress(96))
        except Exception:  # undecodable audio must not lose the reading: every group is flagged instead
            log.exception("test %s: audio transcription failed", test_no)
            words = []
        marks, missing_marks = find_markers(words, listening)
        apply_markers(draft, flags, [g.first for g in groups], marks, missing_marks)
        stats.marks_found = len(marks)
        span = None
        for si, g in enumerate(groups):  # a group without a mark was said somewhere in the group before it
            span = marks.get(g.first, span) if g.part is not None and g.part <= 4 else None
            if span:
                stats.heard[si] = " ".join(w.text for w in words if span[0] <= w.start_ms < span[1])
    return draft, flags, stats
