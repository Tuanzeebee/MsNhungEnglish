"""Postgres job queue over vocab_imports / import_books / import_drafts (FOR UPDATE SKIP LOCKED, no broker)."""

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

STALE = "interval '10 minutes'"  # a running job without a heartbeat this long is reclaimed
# Writes after a claim only touch a draft that is still running, so a worker that hung past STALE cannot
# overwrite the teacher's edits or un-publish a draft. ponytail: a second worker that reclaimed the same
# still-running draft can still race it; add a claim token if more than one worker replica ever runs.
RUNNING = "status IN ('running', 'ai_running')"
# A queued job whose heartbeat_at lies ahead was put off (the AI account's limits): not before then.
DUE = "(heartbeat_at IS NULL OR heartbeat_at <= now())"


class JobLost(Exception):
    """The job is gone (draft reclaimed, retried or published, or the book deleted): stop working on it."""


def _claim(conn, sql):
    with conn.transaction(), conn.cursor(row_factory=dict_row) as cur:
        cur.execute(sql)
        return cur.fetchone()


def claim_book(conn):
    return _claim(conn, f"""
        UPDATE import_books SET status = 'running', heartbeat_at = now()
        WHERE id = (
          SELECT id FROM import_books
          WHERE (status = 'queued' AND {DUE}) OR (status = 'running' AND heartbeat_at < now() - {STALE})
          ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING *""")


def claim_draft(conn):
    return _claim(conn, f"""
        UPDATE import_drafts SET heartbeat_at = now(), updated_at = now(),
          status = CASE WHEN status LIKE 'ai_%' THEN 'ai_running' ELSE 'running' END
        WHERE id = (
          SELECT id FROM import_drafts
          WHERE (status IN ('queued', 'ai_queued') AND {DUE})
             OR (status IN ('running', 'ai_running') AND heartbeat_at < now() - {STALE})
          ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING *""")


def claim_vocab(conn):
    return _claim(conn, f"""
        UPDATE vocab_imports SET status = 'running', heartbeat_at = now()
        WHERE id = (
          SELECT id FROM vocab_imports
          WHERE (status = 'queued' AND {DUE}) OR (status = 'running' AND heartbeat_at < now() - {STALE})
          ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING *""")


def vocab_heartbeat(conn, import_id, done, total):
    cur = conn.execute(
        "UPDATE vocab_imports SET heartbeat_at = now(), done = %s, total = %s WHERE id = %s AND status = 'running'",
        (done, total, import_id),
    )
    if cur.rowcount == 0:
        raise JobLost(import_id)


def finish_vocab(conn, import_id, words, notes):
    conn.execute(
        """UPDATE vocab_imports SET status = 'ready', done = total, error = NULL, words = %s, notes = %s
           WHERE id = %s AND status = 'running'""",
        (Jsonb(words), Jsonb(notes), import_id),
    )


def fail_vocab(conn, import_id, message):
    conn.execute("UPDATE vocab_imports SET status = 'failed', error = %s WHERE id = %s AND status = 'running'", (message, import_id))


def defer_vocab(conn, import_id, retry_at, message):
    conn.execute(
        "UPDATE vocab_imports SET status = 'queued', heartbeat_at = %s, error = %s WHERE id = %s AND status = 'running'",
        (retry_at, message, import_id),
    )


def heartbeat(conn, draft_id, progress):
    cur = conn.execute(f"UPDATE import_drafts SET heartbeat_at = now(), progress = %s WHERE id = %s AND {RUNNING}", (progress, draft_id))
    if cur.rowcount == 0:
        raise JobLost(draft_id)


def finish_draft(conn, draft_id, draft, flags, notes):
    conn.execute(
        """UPDATE import_drafts SET status = 'ready', progress = 100, error = NULL, ai_action = NULL,
             draft = %s, flags = %s, notes = %s, updated_at = now() WHERE id = %s AND """ + RUNNING,
        (Jsonb(draft) if draft is not None else None, Jsonb(flags), Jsonb(notes), draft_id),
    )


def fail_draft(conn, draft_id, message):
    conn.execute(f"UPDATE import_drafts SET status = 'failed', error = %s, updated_at = now() WHERE id = %s AND {RUNNING}", (message, draft_id))


def defer_draft(conn, draft_id, retry_at, message):
    """Back to the queue until retry_at (llm.QuotaExhausted); an AI job stays an AI job."""
    conn.execute(
        f"""UPDATE import_drafts SET heartbeat_at = %s, error = %s, updated_at = now(),
             status = CASE WHEN status = 'ai_running' THEN 'ai_queued' ELSE 'queued' END
           WHERE id = %s AND {RUNNING}""",
        (retry_at, message, draft_id),
    )


def defer_book(conn, book_id, retry_at, message):
    conn.execute(
        "UPDATE import_books SET status = 'queued', heartbeat_at = %s, error = %s WHERE id = %s AND status = 'running'",
        (retry_at, message, book_id),
    )


def get_book(conn, book_id):
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute("SELECT * FROM import_books WHERE id = %s", (book_id,))
        return cur.fetchone()


def fail_book(conn, book_id, message):
    conn.execute("UPDATE import_books SET status = 'failed', error = %s WHERE id = %s", (message, book_id))


def book_heartbeat(conn, book_id):
    if conn.execute("UPDATE import_books SET heartbeat_at = now() WHERE id = %s", (book_id,)).rowcount == 0:
        raise JobLost(book_id)


def finish_book(conn, book_id, files, unrecognized, test_nos):
    """Marks the book ready and queues one draft per test (re-runs keep existing drafts)."""
    with conn.transaction():
        conn.execute(
            "UPDATE import_books SET status = 'ready', error = NULL, files = %s, unrecognized = %s WHERE id = %s",
            (Jsonb(files), Jsonb(unrecognized), book_id),
        )
        for n in test_nos:
            conn.execute(
                "INSERT INTO import_drafts (book_id, test_no) VALUES (%s, %s) ON CONFLICT (book_id, test_no) DO NOTHING",
                (book_id, n),
            )
