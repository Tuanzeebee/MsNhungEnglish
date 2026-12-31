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
    c.execute("DELETE FROM vocab_imports")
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


def test_claims_ai_queued_job(conn):
    d = make_draft(conn, 1, "ai_queued")
    job = db.claim_draft(conn)
    assert job["id"] == d and job["status"] == "ai_running"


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
    d2 = make_draft(conn, 2)
    db.claim_draft(conn)
    db.fail_draft(conn, d2, "Lỗi thử")
    assert conn.execute("SELECT status, error FROM import_drafts WHERE id = %s", (d2,)).fetchone() == ("failed", "Lỗi thử")


def test_a_worker_that_lost_its_job_writes_nothing(conn):
    """Worker A hangs past the stale limit, B reclaims and finishes, the teacher publishes: A's late
    writes must not reset the published draft."""
    d = make_draft(conn, 1)
    db.claim_draft(conn)
    conn.execute("UPDATE import_drafts SET status = 'published', draft = '{\"teacher\": true}' WHERE id = %s", (d,))
    with pytest.raises(db.JobLost):
        db.heartbeat(conn, d, 50)
    db.finish_draft(conn, d, {"exam": {}}, [], [])
    db.fail_draft(conn, d, "late")
    assert conn.execute("SELECT status, draft, error FROM import_drafts WHERE id = %s", (d,)).fetchone() == (
        "published",
        {"teacher": True},
        None,
    )


def test_deferred_draft_waits(conn):
    """A job stopped by a usage limit goes back to the queue, not to failed, and waits for its time."""
    from datetime import datetime, timedelta, timezone

    d = make_draft(conn, 1)
    db.claim_draft(conn)
    db.defer_draft(conn, d, datetime.now(timezone.utc) + timedelta(hours=1), "AI hết lượt")
    assert conn.execute("SELECT status, error FROM import_drafts WHERE id = %s", (d,)).fetchone() == ("queued", "AI hết lượt")
    assert db.claim_draft(conn) is None
    conn.execute("UPDATE import_drafts SET heartbeat_at = now() - interval '1 second' WHERE id = %s", (d,))
    assert db.claim_draft(conn)["id"] == d


def test_deferred_ai_job_stays_an_ai_job(conn):
    from datetime import datetime, timezone

    d = make_draft(conn, 1, "ai_queued")
    db.claim_draft(conn)
    db.defer_draft(conn, d, datetime.now(timezone.utc), "x")
    assert conn.execute("SELECT status FROM import_drafts WHERE id = %s", (d,)).fetchone()[0] == "ai_queued"


def test_defer_book(conn):
    from datetime import datetime, timedelta, timezone

    b = conn.execute("INSERT INTO import_books (title, files) VALUES ('[Dữ liệu mẫu]', '[]') RETURNING id").fetchone()[0]
    db.claim_book(conn)
    db.defer_book(conn, b, datetime.now(timezone.utc) + timedelta(hours=1), "AI hết lượt")
    assert conn.execute("SELECT status, error FROM import_books WHERE id = %s", (b,)).fetchone() == ("queued", "AI hết lượt")
    assert db.claim_book(conn) is None


def test_claim_book(conn):
    b = conn.execute("INSERT INTO import_books (title, files) VALUES ('[Dữ liệu mẫu]', '[]') RETURNING id").fetchone()[0]
    job = db.claim_book(conn)
    assert job["id"] == b and job["status"] == "running"
    assert db.claim_book(conn) is None


def test_run_once_flags_missing_files(conn):
    """A test with no files of its own still becomes a ready draft that lists what is missing."""
    from psycopg.types.json import Jsonb

    from worker import main

    page = {"index": 0, "role": "questions", "test_no": 5, "tests": [], "rotation": 0}
    files = [{"path": "Test 5/ĐỀ.pdf", "key": "uploads/a.pdf", "size": 1, "kind": "doc", "test_no": 5, "pages": [page]}]
    book = conn.execute(
        "INSERT INTO import_books (title, status, files) VALUES ('[Dữ liệu mẫu]', 'ready', %s) RETURNING id", (Jsonb(files),)
    ).fetchone()[0]
    d = conn.execute("INSERT INTO import_drafts (book_id, test_no) VALUES (%s, 3) RETURNING id", (book,)).fetchone()[0]
    assert main.run_once(conn) is True
    status, flags, draft = conn.execute("SELECT status, flags, draft FROM import_drafts WHERE id = %s", (d,)).fetchone()
    assert status == "ready"
    assert sorted(f["message"] for f in flags if f["kind"] == "missing_file") == [
        "Không tìm thấy bảng đáp án của Test 3.",
        "Không tìm thấy trang đề của Test 3 trong các file đã tải lên.",
        "Thiếu file audio (.mp3).",
    ]
    assert sum(f["kind"] == "missing_question" for f in flags) == 200
    assert draft["exam"]["title"] == "[Dữ liệu mẫu] – Test 3" and draft["exam"]["sections"] == []
    assert main.run_once(conn) is False


def test_book_job_defers_on_quota(conn, monkeypatch):
    from datetime import datetime, timedelta, timezone

    from worker import llm, main, pipeline

    def quota(*_):
        raise llm.QuotaExhausted(datetime(2026, 12, 17, 1, 5, tzinfo=timezone.utc) + timedelta(days=3650))

    monkeypatch.setattr(pipeline, "map_book", quota)
    b = conn.execute("INSERT INTO import_books (title, files) VALUES ('[Dữ liệu mẫu]', '[]') RETURNING id").fetchone()[0]
    assert main.run_once(conn) is True
    status, error = conn.execute("SELECT status, error FROM import_books WHERE id = %s", (b,)).fetchone()
    assert status == "queued" and "08:05" in error and "phần đã đọc được giữ lại" in error
    assert main.run_once(conn) is False  # waits for its time


def test_book_job_classifies_and_creates_drafts(conn, monkeypatch):
    """Uses the dev S3 (compose); the files are tiny self-made bytes, never real ETS material."""
    import io
    import uuid
    import zipfile

    from psycopg.types.json import Jsonb

    from worker import main, pipeline, s3

    page = {"index": 0, "role": "questions", "test_no": 3, "tests": [], "rotation": 0}
    monkeypatch.setattr(pipeline, "map_book", lambda files, read, client, hb, notes: notes.append("Book/x.pdf: ghi chú") or [
        {**f, "pages": [page]} if f["kind"] == "doc" else f for f in files])
    run = uuid.uuid4().hex
    s3.put(f"uploads/test-{run}/key.pdf", b"%PDF-1.4 shared key", "application/pdf")
    s3.put(f"uploads/test-{run}/de.pdf", b"%PDF-1.4 exam 3", "application/pdf")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("Book/Test 4/AUDIO.mp3", b"ID3 fake audio")
        z.writestr("Book/Test 4/ĐÁP ÁN ACBD LISTENING.pdf", b"%PDF-1.4 shared key")
        z.writestr("__MACOSX/Book/Test 4/._AUDIO.mp3", b"junk")
    s3.put(f"uploads/test-{run}/book.zip", buf.getvalue(), "application/zip")
    files = [
        {"path": "Book/Test 3/ĐÁP ÁN ACBD LISTENING.pdf", "key": f"uploads/test-{run}/key.pdf", "size": 19},
        {"path": "Book/Test 3/ĐỀ.pdf", "key": f"uploads/test-{run}/de.pdf", "size": 15},
        {"path": "Book/more.zip", "key": f"uploads/test-{run}/book.zip", "size": len(buf.getvalue())},
        {"path": "Book/notes.docx", "key": "", "size": 9},
    ]
    book = conn.execute(
        "INSERT INTO import_books (title, files) VALUES ('[Dữ liệu mẫu]', %s) RETURNING id", (Jsonb(files),)
    ).fetchone()[0]

    assert main.run_once(conn) is True
    status, saved, unrecognized = conn.execute(
        "SELECT status, files, unrecognized FROM import_books WHERE id = %s", (book,)
    ).fetchone()
    assert status == "ready"
    assert unrecognized == ["Book/notes.docx", "Book/x.pdf: ghi chú"]  # page-map notes are listed too
    kinds = sorted((f["test_no"], f["kind"]) for f in saved if f.get("kind"))
    assert kinds == [(0, "doc"), (3, "doc"), (4, "audio")]
    assert all(f["key"].startswith(("uploads/", "imports/")) for f in saved if f.get("kind"))
    drafts = conn.execute("SELECT test_no, status FROM import_drafts WHERE book_id = %s ORDER BY test_no", (book,)).fetchall()
    assert drafts == [(3, "queued"), (4, "queued")]


def test_a_listening_upload_needs_no_test_folders(conn, monkeypatch):
    """Loose files "de.pdf" + "nghe.mp3": the audio used to be dropped for not sitting in a "Test N" folder."""
    from psycopg.types.json import Jsonb

    from worker import main, pipeline

    page = {"index": 0, "role": "questions", "test_no": 5, "tests": [], "rotation": 0}
    monkeypatch.setattr(pipeline, "map_book", lambda files, read, client, hb, notes: [
        {**f, "pages": [page]} if f["kind"] == "doc" else f for f in files])
    files = [{"path": "de.pdf", "key": "uploads/a.pdf", "size": 1, "sha256": "a"}, {"path": "nghe.mp3", "key": "uploads/b.mp3", "size": 1, "sha256": "b"}]
    book = conn.execute("INSERT INTO import_books (title, files, kind) VALUES ('[Dữ liệu mẫu]', %s, 'listening') RETURNING id", (Jsonb(files),)).fetchone()[0]
    assert main.run_once(conn) is True
    saved, unrecognized = conn.execute("SELECT files, unrecognized FROM import_books WHERE id = %s", (book,)).fetchone()
    assert [(f["kind"], f["test_no"]) for f in saved] == [("doc", 5), ("audio", 5)] and unrecognized == []
    halves = []
    monkeypatch.setattr(pipeline, "run", lambda *a, half=None, **kw: halves.append(half) or (
        {"exam": {"title": "T", "sections": []}, "sources": [], "pages": []}, [], pipeline.Stats()))
    assert main.run_once(conn) is True
    assert halves == ["listening"]


def test_auto_check_out_of_quota_still_finishes_the_draft(conn, monkeypatch):
    from datetime import datetime, timezone

    from worker import assist, llm, main, pipeline

    def no_quota(*a, **kw):
        raise llm.QuotaExhausted(datetime.now(timezone.utc))

    monkeypatch.setenv("OPENAI_API_KEY", "test-key-not-real")
    monkeypatch.setattr(pipeline, "run", lambda *a, **kw: ({"exam": {"title": "T", "sections": []}, "sources": [], "pages": []}, [], pipeline.Stats()))
    monkeypatch.setattr(assist, "run_fix", no_quota)
    book = conn.execute("INSERT INTO import_books (title, status, files, auto_ai) VALUES ('[Dữ liệu mẫu]', 'ready', '[]', true) RETURNING id").fetchone()[0]
    d = conn.execute("INSERT INTO import_drafts (book_id, test_no) VALUES (%s, 3) RETURNING id", (book,)).fetchone()[0]
    assert main.run_once(conn) is True
    status, notes = conn.execute("SELECT status, notes FROM import_drafts WHERE id = %s", (d,)).fetchone()
    assert status == "ready"
    assert notes == [{"path": "", "text": "AI chưa tự kiểm tra được vì hết lượt; cô bấm \"AI kiểm tra\" sau."}]


def test_a_test_without_a_key_comes_out_solved_with_one_line_to_approve(conn, monkeypatch):
    from worker import main, pipeline

    class Solver:
        def call(self, kind, parts, schema, version=1, check=None):
            assert kind == "solve"
            return {"answers": [{"id": 1, "answer": "C", "sure": True}]}

    question = {"prompt": "A ___", "explanation": "", "options": [{"content": c, "is_correct": False} for c in "wxyz"]}
    draft = {"exam": {"title": "T", "sections": [{"part": 5, "questions": [question]}]}, "sources": [], "pages": []}
    flags = [{"path": "sections[0].questions[0]", "kind": "answer_missing", "message": "Câu 101: Không tìm thấy đáp án"},
             {"path": "", "kind": "missing_file", "message": pipeline.NO_KEY.format(3)}]
    stats = pipeline.Stats(notes=["Không có audio."])
    monkeypatch.setenv("OPENAI_API_KEY", "test-key-not-real")
    monkeypatch.setattr(pipeline, "run", lambda *a, **kw: (draft, flags, stats))
    monkeypatch.setattr(main, "client", Solver)
    book = conn.execute("INSERT INTO import_books (title, status, files, auto_ai) VALUES ('[Dữ liệu mẫu]', 'ready', '[]', true) RETURNING id").fetchone()[0]
    d = conn.execute("INSERT INTO import_drafts (book_id, test_no) VALUES (%s, 3) RETURNING id", (book,)).fetchone()[0]
    assert main.run_once(conn) is True
    status, saved, left, notes = conn.execute("SELECT status, draft, flags, notes FROM import_drafts WHERE id = %s", (d,)).fetchone()
    assert status == "ready" and [f["path"] for f in left] == [""] and "AI đã tự giải 1 câu" in left[0]["message"]
    assert [o["is_correct"] for o in saved["exam"]["sections"][0]["questions"][0]["options"]] == [False, False, True, False]
    assert {"path": "", "text": "Không có audio."} in notes


def test_a_book_imported_by_the_old_ocr_asks_for_a_new_upload(conn):
    from psycopg.types.json import Jsonb

    from worker import main

    files = [{"path": "Test 3/ĐỀ.pdf", "key": "uploads/a.pdf", "size": 1, "kind": "exam_pdf", "test_no": 3}]
    book = conn.execute("INSERT INTO import_books (title, status, files) VALUES ('[Dữ liệu mẫu]', 'ready', %s) RETURNING id", (Jsonb(files),)).fetchone()[0]
    d = conn.execute("INSERT INTO import_drafts (book_id, test_no) VALUES (%s, 3) RETURNING id", (book,)).fetchone()[0]
    assert main.run_once(conn) is True
    status, error = conn.execute("SELECT status, error FROM import_drafts WHERE id = %s", (d,)).fetchone()
    assert status == "failed" and "tải lại sách" in error


def test_quota_messages():
    from datetime import datetime, timezone

    from worker import llm, main

    at = datetime(2026, 12, 17, 8, 5, tzinfo=timezone.utc)
    later = "máy sẽ tự đọc tiếp lúc 15:05, phần đã đọc được giữ lại."
    assert main.quota_message(llm.QuotaExhausted(at)) == f"AI đang bị giới hạn lượt; {later}"
    assert main.quota_message(llm.QuotaExhausted(at, "billing")) == f"Tài khoản AI hết tiền, nhờ kỹ thuật nạp thêm; {later}"
    assert main.quota_message(llm.QuotaExhausted(at, "config")) == f"Khóa hoặc model AI chưa đúng, nhờ kỹ thuật kiểm tra; {later}"
    assert main.quota_message(llm.Busy(at)) == f"AI đang quá tải; {later}"


def test_a_book_deleted_while_it_is_read_stops_the_worker(conn):
    """Every page map call costs money: the next heartbeat after the delete ends the job."""
    make_draft(conn, 1)
    book = db.claim_book(conn)
    db.book_heartbeat(conn, book["id"])
    conn.execute("DELETE FROM import_books WHERE id = %s", (book["id"],))
    with pytest.raises(db.JobLost):
        db.book_heartbeat(conn, book["id"])


# ---- vocabulary files (/quan-tri/tu-vung) ----


def make_vocab(conn, status="queued", heartbeat_sql="NULL"):
    return conn.execute(
        f"""INSERT INTO vocab_imports (file_name, file_key, status, heartbeat_at)
            VALUES ('[Dữ liệu mẫu] Unit 5.pdf', 'uploads/2026/12/0123456789abcdef01234567.pdf', %s, {heartbeat_sql}) RETURNING id""",
        (status,),
    ).fetchone()[0]


def vocab_row(conn, i, columns="status, error"):
    return conn.execute(f"SELECT {columns} FROM vocab_imports WHERE id = %s", (i,)).fetchone()


GO = {"word": "go", "meaning": "đi", "family": "", "part_of_speech": "", "ipa": "/ɡəʊ/", "example": "", "ai": ["ipa"]}


@pytest.fixture
def reads(monkeypatch):
    """Replaces S3, the model and the reading: reads(fn) makes fn the reader."""
    from worker import main, s3, vocab_import

    class Client:
        tokens = {"input": 0, "output": 0}

    monkeypatch.setattr(main, "client", Client)
    monkeypatch.setattr(s3, "size", lambda key: 1000)
    monkeypatch.setattr(s3, "get", lambda key: b"file")
    return lambda fn: monkeypatch.setattr(vocab_import, "read", fn)


def test_vocab_job_finishes(conn, reads):
    from worker import main

    seen = []

    def read(client, data, name, tick):
        seen.append((data, name.rsplit(".", 1)[-1]))
        tick(0, 2)
        assert vocab_row(conn, i, "status, done, total") == ("running", 0, 2)
        tick(1, 2)
        assert vocab_row(conn, i, "done") == (1,)
        tick(2, 2)
        return [GO], ["Trang 2: x"]

    reads(read)
    i = make_vocab(conn)
    conn.execute("UPDATE vocab_imports SET error = 'AI đang quá tải' WHERE id = %s", (i,))
    assert main.run_once(conn) is True
    assert vocab_row(conn, i, "status, words, notes, done, total, error") == ("ready", [GO], ["Trang 2: x"], 2, 2, None)
    assert seen == [(b"file", "pdf")]
    assert main.run_once(conn) is False


def test_vocab_job_is_taken_first(conn, reads):
    """A few pages the teacher is waiting for, before a book that takes many minutes."""
    from worker import main

    reads(lambda *a: ([GO], []))
    b = conn.execute("INSERT INTO import_books (title, files) VALUES ('[Dữ liệu mẫu]', '[]') RETURNING id").fetchone()[0]
    i = make_vocab(conn)
    assert main.run_once(conn) is True
    assert vocab_row(conn, i, "status") == ("ready",)
    assert conn.execute("SELECT status FROM import_books WHERE id = %s", (b,)).fetchone() == ("queued",)


def test_vocab_bad_file(conn, reads):
    from worker import main, vocab_import

    def read(*a):
        raise vocab_import.BadFile("File PDF có mật khẩu.")

    reads(read)
    i = make_vocab(conn)
    assert main.run_once(conn) is True
    assert vocab_row(conn, i) == ("failed", "File PDF có mật khẩu.")


def test_vocab_unexpected_error(conn, reads):
    from worker import main

    reads(lambda *a: 1 / 0)
    i = make_vocab(conn)
    assert main.run_once(conn) is True
    assert vocab_row(conn, i) == ("failed", "Không đọc được file. Cô thử tải lại; nếu vẫn lỗi, báo cho kỹ thuật.")


def test_vocab_file_too_big(conn, reads, monkeypatch):
    """The size the browser checked is not proof: S3 says how big the file is, before it is loaded."""
    from worker import main, s3, vocab_import

    reads(lambda *a: pytest.fail("read"))
    monkeypatch.setattr(s3, "size", lambda key: vocab_import.MAX_BYTES + 1)
    monkeypatch.setattr(s3, "get", lambda key: pytest.fail("loaded"))
    i = make_vocab(conn)
    assert main.run_once(conn) is True
    assert vocab_row(conn, i) == ("failed", "File lớn hơn 20 MB.")


def test_vocab_defers_on_quota(conn, reads):
    from datetime import datetime, timedelta, timezone

    from worker import llm, main

    def read(*a):
        raise llm.QuotaExhausted(datetime(2026, 12, 17, 1, 5, tzinfo=timezone.utc) + timedelta(days=3650), "billing")

    reads(read)
    i = make_vocab(conn)
    assert main.run_once(conn) is True
    status, error = vocab_row(conn, i)
    assert status == "queued" and "hết tiền" in error and "08:05" in error
    assert main.run_once(conn) is False  # waits for its time


def test_vocab_cancelled(conn, reads):
    """"Hủy đọc" deletes the row: the next heartbeat ends the job before another page is paid for."""
    from worker import main

    after = []

    def read(client, data, name, tick):
        tick(0, 100)
        conn.execute("DELETE FROM vocab_imports")
        tick(1, 100)
        after.append("read on")

    reads(read)
    make_vocab(conn)
    assert main.run_once(conn) is True
    assert after == [] and conn.execute("SELECT count(*) FROM vocab_imports").fetchone() == (0,)


def test_vocab_reclaims_stale(conn):
    stale = make_vocab(conn, "running", "now() - interval '11 minutes'")
    make_vocab(conn, "running", "now() - interval '1 minute'")
    assert db.claim_vocab(conn)["id"] == stale
    assert db.claim_vocab(conn) is None
