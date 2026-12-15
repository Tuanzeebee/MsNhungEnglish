"""Queue tests against the real msnhung_test database (schema comes from the Go integration tests,
which `make test` runs first). Skipped without TEST_DATABASE_URL."""

import os

import pytest

URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL not set")

if URL:
    import psycopg

    from worker import db


@pytest.fixture
def conn():
    c = psycopg.connect(URL, autocommit=True)
    c.execute("DELETE FROM import_books")
    yield c
    c.close()


def make_draft(conn, test_no, status="queued", heartbeat_sql="NULL"):
    book = conn.execute("INSERT INTO import_books (title, files) VALUES ('[Dữ liệu mẫu]', '[]') RETURNING id").fetchone()[0]
    return conn.execute(
        f"INSERT INTO import_drafts (book_id, test_no, status, heartbeat_at) VALUES (%s, %s, %s, {heartbeat_sql}) RETURNING id",
        (book, test_no, status),
    ).fetchone()[0]


def test_claim_reclaims_stale(conn):
    stale = make_draft(conn, 1, "running", "now() - interval '11 minutes'")
    make_draft(conn, 2, "running", "now() - interval '1 minute'")
    job = db.claim_draft(conn)
    assert job is not None and job["id"] == stale and job["status"] == "running"
    assert db.claim_draft(conn) is None


def test_claim_gemini_keeps_gemini_status(conn):
    d = make_draft(conn, 1, "gemini_queued")
    job = db.claim_draft(conn)
    assert job["id"] == d and job["status"] == "gemini_running"


def test_claim_is_exclusive(conn):
    make_draft(conn, 1)
    make_draft(conn, 2)
    other = psycopg.connect(URL, autocommit=True)
    try:
        with conn.transaction():  # keeps the first claim's row lock open
            a = db.claim_draft(conn)
            b = db.claim_draft(other)
        assert a is not None and b is not None and a["id"] != b["id"]
        assert db.claim_draft(other) is None
    finally:
        other.close()


def test_finish_and_fail(conn):
    d = make_draft(conn, 1)
    db.claim_draft(conn)
    db.heartbeat(conn, d, 40)
    db.finish_draft(conn, d, {"exam": {}}, [{"path": "", "kind": "missing_file", "message": "x"}], [])
    row = conn.execute("SELECT status, progress, draft, flags FROM import_drafts WHERE id = %s", (d,)).fetchone()
    assert row[0] == "ready" and row[1] == 100 and row[2] == {"exam": {}} and row[3][0]["kind"] == "missing_file"
    db.fail_draft(conn, d, "Lỗi thử")
    assert conn.execute("SELECT status, error FROM import_drafts WHERE id = %s", (d,)).fetchone() == ("failed", "Lỗi thử")


def test_claim_book(conn):
    b = conn.execute("INSERT INTO import_books (title, files) VALUES ('[Dữ liệu mẫu]', '[]') RETURNING id").fetchone()[0]
    job = db.claim_book(conn)
    assert job["id"] == b and job["status"] == "running"
    assert db.claim_book(conn) is None


def test_run_once_flags_missing_files(conn):
    from psycopg.types.json import Jsonb

    from worker import main

    files = [
        {"path": "Test 3/ĐỀ.pdf", "key": "uploads/a.pdf", "size": 1, "kind": "exam_pdf", "test_no": 3},
        {"path": "Test 1/ĐÁP ÁN LISTENING.pdf", "key": "uploads/b.pdf", "size": 1, "kind": "key_listening", "test_no": 0},
    ]
    book = conn.execute(
        "INSERT INTO import_books (title, status, files) VALUES ('[Dữ liệu mẫu]', 'ready', %s) RETURNING id", (Jsonb(files),)
    ).fetchone()[0]
    d = conn.execute("INSERT INTO import_drafts (book_id, test_no) VALUES (%s, 3) RETURNING id", (book,)).fetchone()[0]
    assert main.run_once(conn) is True
    status, flags = conn.execute("SELECT status, flags FROM import_drafts WHERE id = %s", (d,)).fetchone()
    assert status == "ready"
    assert sorted(f["message"] for f in flags) == ["Thiếu file audio (.mp3).", "Thiếu đáp án Reading."]
    assert main.run_once(conn) is False
