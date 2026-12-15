"""ocr-worker entry point: polls the import queue (books first, then drafts) forever."""

import hashlib
import logging
import os
import tempfile
import time
import traceback
import zipfile

import psycopg

from worker import db, s3
from worker.classify import classify, fold, is_junk, kind_of

log = logging.getLogger("ocr-worker")

# Files each test needs; shared answer keys live under test_no 0 ("chung cho cả sách").
REQUIRED = {
    "exam_pdf": "Thiếu file đề (ĐỀ.pdf).",
    "audio": "Thiếu file audio (.mp3).",
    "key_listening": "Thiếu đáp án Listening.",
    "key_reading": "Thiếu đáp án Reading.",
}


def files_for(book, test_no):
    """{kind: [file, ...]} for one test, shared (test_no 0) files included."""
    out = {}
    for f in book["files"]:
        if f.get("kind") and f.get("test_no") in (0, test_no):
            out.setdefault(f["kind"], []).append(f)
    return out


def missing_file_flags(files):
    return [{"path": "", "kind": "missing_file", "message": msg} for kind, msg in REQUIRED.items() if kind not in files]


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
                if not kind_of(folded):  # not uploaded: listed as unrecognized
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
    db.finish_book(conn, book["id"], placed, unrecognized, sorted(n for n in tests if n > 0))


def process_draft(conn, job):
    book = db.get_book(conn, job["book_id"])
    files = files_for(book, job["test_no"])
    # The OCR pipeline (A4) builds the exam; until then a draft only reports missing files.
    db.finish_draft(conn, job["id"], None, missing_file_flags(files), [])


def run_once(conn):
    """Handles one job. Returns False when the queue is empty."""
    book = db.claim_book(conn)
    if book:
        try:
            process_book(conn, book)
        except Exception:
            log.error("book %s failed:\n%s", book["id"], traceback.format_exc())
            db.fail_book(conn, book["id"], "Không đọc được các file đã tải lên. Hãy thử tải lại; nếu vẫn lỗi, báo cho kỹ thuật.")
        return True
    job = db.claim_draft(conn)
    if job:
        try:
            process_draft(conn, job)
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
