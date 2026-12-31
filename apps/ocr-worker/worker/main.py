"""ocr-worker entry point: polls the import queue (vocabulary files first, then books, then drafts) forever."""

import hashlib
import json
import logging
import os
import secrets
import tempfile
import time
import traceback
import zipfile
from datetime import timedelta, timezone

import psycopg

from worker import assist, db, llm, s3
from worker.classify import classify, fold, is_junk, kind_of, useful

log = logging.getLogger("ocr-worker")
VN = timezone(timedelta(hours=7))  # the teacher's clock, for the "reads on at HH:MM" message
_client = None


def client():
    """AI client whose replies are cached in S3: a retried or deferred job pays only for new pages."""
    global _client
    if _client is None:

        def cache_get(key):
            try:
                return json.loads(s3.get(f"imports/cache/{key}.json"))
            except Exception:  # missing (the usual case) or unreadable: ask the model
                return None

        def cache_put(key, value):
            s3.put(f"imports/cache/{key}.json", json.dumps(value, ensure_ascii=False).encode(), "application/json")

        _client = llm.Client(cache_get=cache_get, cache_put=cache_put)
    return _client


QUOTA_REASONS = {
    "rate": "AI đang bị giới hạn lượt",
    "billing": "Tài khoản AI hết tiền, nhờ kỹ thuật nạp thêm",
    "config": "Khóa hoặc model AI chưa đúng, nhờ kỹ thuật kiểm tra",
    "busy": "AI đang quá tải",
}


def quota_message(e):
    at = f"máy sẽ tự đọc tiếp lúc {e.retry_at.astimezone(VN):%H:%M}, phần đã đọc được giữ lại."
    return f"{QUOTA_REASONS[e.reason]}; {at}"


def files_for(book, test_no):
    """This test's files, shared (test_no 0) files included."""
    return [f for f in book["files"] if f.get("kind") and f.get("test_no") in (0, test_no)]


CONTENT_TYPES = {"pdf": "application/pdf", "mp3": "audio/mpeg", "m4a": "audio/mp4", "wav": "audio/wav", "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png"}


def zip_name(info):
    """Entry name as text: macOS zips store UTF-8 bytes without the UTF-8 flag."""
    if info.flag_bits & 0x800:
        return info.filename
    try:
        return info.filename.encode("cp437").decode("utf-8")
    except UnicodeError:
        return info.filename


def expand_zip(conn, book_id, f):
    """Uploads the zip's useful entries to S3 and returns them as files ({path, key, size, sha256})."""
    out = []
    with tempfile.TemporaryDirectory() as tmp:
        local = os.path.join(tmp, "book.zip")
        s3.download(f["key"], local)
        with zipfile.ZipFile(local) as z:
            for i, info in enumerate(z.infolist()):
                name = zip_name(info)
                if info.is_dir() or is_junk(name):
                    continue
                folded = fold(name).rsplit("/", 1)[-1]
                if not useful(folded):  # not uploaded: listed as unrecognized
                    out.append({"path": name, "key": "", "size": info.file_size})
                    continue
                h = hashlib.sha256()
                with z.open(info) as src:
                    for chunk in iter(lambda: src.read(1 << 20), b""):
                        h.update(chunk)
                ext = folded.rsplit(".", 1)[-1]
                key = f"imports/book-{book_id}/zip-{i}-{h.hexdigest()[:16]}.{ext}"
                with z.open(info) as src:
                    s3.put_file(key, src, CONTENT_TYPES.get(ext, "application/octet-stream"))
                out.append({"path": name, "key": key, "size": info.file_size, "sha256": h.hexdigest()})
                db.book_heartbeat(conn, book_id)
    return out


def process_vocab(conn, job):
    from worker import vocab_import  # heavy imports (OpenCV, PyMuPDF) only where pages are read

    pages = 0

    def tick(done, total):
        nonlocal pages
        pages = total
        db.vocab_heartbeat(conn, job["id"], done, total)

    try:
        if s3.size(job["file_key"]) > vocab_import.MAX_BYTES:
            raise vocab_import.BadFile("File lớn hơn 20 MB.")
        before = dict(client().tokens)
        words, notes = vocab_import.read(client(), s3.get(job["file_key"]), job["file_key"], tick)
    except vocab_import.BadFile as e:
        db.fail_vocab(conn, job["id"], str(e))
        return
    db.finish_vocab(conn, job["id"], words, notes)
    used = {k: client().tokens[k] - before[k] for k in before}
    log.info("vocabulary file %s read: %s pages or parts, %s words, %s notes, tokens %s", job["id"], pages, len(words), len(notes), used)


def process_book(conn, book):
    files = []
    for f in book["files"]:
        if is_junk(f["path"]):
            continue
        if f.get("key") and fold(f["path"]).endswith(".zip"):
            files += expand_zip(conn, book["id"], f)
            continue
        if f.get("key") and not f.get("sha256"):
            f = {**f, "sha256": s3.sha256(f["key"])}
            db.book_heartbeat(conn, book["id"])
        files.append(f)
    tests, unrecognized = classify(files)
    placed = [x for groups in tests.values() for group in groups.values() for x in group]
    loose = book.get("kind", "book") != "book"  # files picked one by one, not a book folder
    if loose:
        audio = [f for f in files if f["path"] in unrecognized and f.get("key") and kind_of(fold(f["path"])) == "audio"]
        placed += [{**f, "kind": "audio", "test_no": 0} for f in audio]
        unrecognized = [p for p in unrecognized if p not in {f["path"] for f in audio}]
    from worker import bookmap, pipeline  # heavy imports (OpenCV, PyMuPDF) only where pages are read

    notes = []  # pages the map could not place, listed with the unrecognized files
    placed = pipeline.map_book(placed, lambda f: s3.get(f["key"]), client(), lambda: db.book_heartbeat(conn, book["id"]), notes)
    if loose:
        placed, more = (bookmap.settle_custom if book["kind"] == "custom" else bookmap.settle)(placed)
        notes += more
    db.finish_book(conn, book["id"], placed, unrecognized + notes, sorted(bookmap.tests_of(placed)))


def crop_jpeg(page_key, box):
    """JPEG of box [x, y, w, h] on a stored page scan (what the model is shown for one question)."""
    import cv2
    import numpy as np

    from worker import crops, pages
    from worker.reader import Box

    img = cv2.cvtColor(cv2.imdecode(np.frombuffer(s3.get(page_key), np.uint8), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)
    return pages.jpeg(crops.crop(img, Box(0, *box)), quality=90)


def solve(test_no, draft, flags, heard, tick):
    """Lets the AI answer what has no answer; a solved test no longer misses its key."""
    from worker import pipeline

    if assist.run_solve(draft, flags, crop_jpeg, client(), heard, tick):
        flags[:] = [f for f in flags if f["message"] not in (pipeline.NO_KEY.format(test_no), pipeline.NO_KEY_CUSTOM)]


def process_ai(conn, job):
    draft, flags, notes = job["draft"], list(job["flags"] or []), list(job["notes"] or [])
    done = [0]

    def tick():
        done[0] += 1
        db.heartbeat(conn, job["id"], min(99, done[0]))

    if job["ai_action"] == "translate":
        assist.run_translate(draft, notes, client(), tick=tick)
    else:
        assist.run_fix(draft, flags, notes, crop_jpeg, client(), tick=tick)
        solve(job["test_no"], draft, flags, {}, tick)
    db.finish_draft(conn, job["id"], draft, flags, notes)


def process_draft(conn, job):
    from worker import pipeline  # heavy imports (OpenCV, PyMuPDF, whisper) only where pages are read
    from worker.audio import transcribe_words

    if job["status"] == "ai_running":
        return process_ai(conn, job)
    book = db.get_book(conn, job["book_id"])
    files = files_for(book, job["test_no"])
    if any(f["kind"] not in ("doc", "audio") for f in files):  # sorted by the OCR worker: no page map
        db.fail_draft(conn, job["id"], "Sách này được nhập bằng bản cũ (đọc chữ OCR). Cô hãy tải lại sách để AI đọc.")
        return
    prefix = f"imports/{book['id']}-{secrets.token_hex(6)}"

    def store(name, data):
        key = f"{prefix}/{name}"
        return key, s3.put(key, data, "image/jpeg")

    audio = [f for f in files if f["kind"] == "audio"]
    draft, flags, stats = pipeline.run(
        job["test_no"], book["title"], files,
        read=lambda f: s3.get(f["key"]),
        store=store,
        audio_url=s3.public_url(audio[0]["key"]) if audio else None,
        client=client(),
        progress=lambda pct: db.heartbeat(conn, job["id"], pct),
        transcribe=transcribe_words,
        half=book["kind"] if book["kind"] != "book" else None,
    )
    notes = [{"path": "", "text": text} for text in stats.notes]
    if book.get("auto_ai") and os.environ.get("OPENAI_API_KEY") and draft:
        tick = lambda: db.heartbeat(conn, job["id"], 99)
        try:
            assist.run_fix(draft, flags, notes, crop_jpeg, client(), tick=tick)
            solve(job["test_no"], draft, flags, stats.heard, tick)
        except llm.QuotaExhausted:  # the reading is done: hand it over rather than wait for the optional check
            notes.append({"path": "", "text": 'AI chưa tự kiểm tra được vì hết lượt; cô bấm "AI kiểm tra" sau.'})
    db.finish_draft(conn, job["id"], draft, flags, notes)


def run_once(conn):
    """Handles one job. Returns False when the queue is empty."""
    words = db.claim_vocab(conn)  # first: a few pages the teacher waits for, against many minutes for a book
    if words:
        try:
            process_vocab(conn, words)
        except llm.QuotaExhausted as e:
            log.info("vocabulary file %s put off (%s) until %s", words["id"], e.reason, e.retry_at)
            db.defer_vocab(conn, words["id"], e.retry_at, quota_message(e))
        except db.JobLost:
            log.info("vocabulary file %s was cancelled while it was read: dropped", words["id"])
        except Exception:
            log.error("vocabulary file %s failed:\n%s", words["id"], traceback.format_exc())
            db.fail_vocab(conn, words["id"], "Không đọc được file. Cô thử tải lại; nếu vẫn lỗi, báo cho kỹ thuật.")
        return True
    book = db.claim_book(conn)
    if book:
        try:
            process_book(conn, book)
        except llm.QuotaExhausted as e:
            log.info("book %s put off (%s) until %s", book["id"], e.reason, e.retry_at)
            db.defer_book(conn, book["id"], e.retry_at, quota_message(e))
        except db.JobLost:
            log.info("book %s was deleted while it was read: dropped", book["id"])
        except Exception:
            log.error("book %s failed:\n%s", book["id"], traceback.format_exc())
            db.fail_book(conn, book["id"], "Không đọc được các file đã tải lên. Hãy thử tải lại; nếu vẫn lỗi, báo cho kỹ thuật.")
        return True
    job = db.claim_draft(conn)
    if job:
        try:
            process_draft(conn, job)
        except llm.QuotaExhausted as e:
            log.info("draft %s put off (%s) until %s", job["id"], e.reason, e.retry_at)
            db.defer_draft(conn, job["id"], e.retry_at, quota_message(e))
        except db.JobLost:
            log.info("draft %s is no longer running here (reclaimed, retried, published or deleted): dropped", job["id"])
        except Exception:
            log.error("draft %s failed:\n%s", job["id"], traceback.format_exc())
            db.fail_draft(conn, job["id"], "Xử lý đề bị lỗi. Bấm Chạy lại; nếu vẫn lỗi, báo cho kỹ thuật.")
        return True
    return False


def run_forever(poll_seconds=3):
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    log.info("ocr-worker started")
    while True:
        try:
            with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as conn:
                while run_once(conn):
                    pass
        except psycopg.Error as e:  # database restarting or not migrated yet (make dev): retry later
            log.warning("database unavailable: %s", e)
        time.sleep(poll_seconds)


if __name__ == "__main__":
    run_forever()
