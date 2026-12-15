"""ocr-worker entry point: polls the import queue (books first, then drafts) forever."""

import logging
import os
import time
import traceback

import psycopg

from worker import db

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


def process_book(conn, book):
    raise NotImplementedError("book import arrives in Task 4")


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
