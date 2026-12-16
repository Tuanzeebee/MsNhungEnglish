"""Postgres job queue over import_books / import_drafts (FOR UPDATE SKIP LOCKED, no broker)."""

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

STALE = "interval '10 minutes'"  # a running job without a heartbeat this long is reclaimed
# Writes after a claim only touch a draft that is still running, so a worker that hung past STALE cannot
# overwrite the teacher's edits or un-publish a draft. ponytail: a second worker that reclaimed the same
# still-running draft can still race it; add a claim token if more than one worker replica ever runs.
RUNNING = "status IN ('running', 'gemini_running')"
# A queued job whose heartbeat_at lies ahead was put off (Gemini's daily quota): not before then.
DUE = "(heartbeat_at IS NULL OR heartbeat_at <= now())"


class JobLost(Exception):
    """The draft is no longer running (reclaimed, retried or published): stop working on it."""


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
          status = CASE WHEN status LIKE 'gemini_%' THEN 'gemini_running' ELSE 'running' END
        WHERE id = (
          SELECT id FROM import_drafts
          WHERE (status IN ('queued', 'gemini_queued') AND {DUE})
             OR (status IN ('running', 'gemini_running') AND heartbeat_at < now() - {STALE})
          ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING *""")


def heartbeat(conn, draft_id, progress):
    cur = conn.execute(f"UPDATE import_drafts SET heartbeat_at = now(), progress = %s WHERE id = %s AND {RUNNING}", (progress, draft_id))
    if cur.rowcount == 0:
        raise JobLost(draft_id)


def finish_draft(conn, draft_id, draft, flags, notes):
    conn.execute(
        """UPDATE import_drafts SET status = 'ready', progress = 100, error = NULL, gemini_action = NULL,
             draft = %s, flags = %s, notes = %s, updated_at = now() WHERE id = %s AND """ + RUNNING,
        (Jsonb(draft) if draft is not None else None, Jsonb(flags), Jsonb(notes), draft_id),
    )


def fail_draft(conn, draft_id, message):
    conn.execute(f"UPDATE import_drafts SET status = 'failed', error = %s, updated_at = now() WHERE id = %s AND {RUNNING}", (message, draft_id))


def defer_draft(conn, draft_id, retry_at, message):
    """Back to the queue until retry_at (Gemini quota); a Gemini job stays a Gemini job."""
    conn.execute(
        f"""UPDATE import_drafts SET heartbeat_at = %s, error = %s, updated_at = now(),
             status = CASE WHEN status = 'gemini_running' THEN 'gemini_queued' ELSE 'queued' END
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
    conn.execute("UPDATE import_books SET heartbeat_at = now() WHERE id = %s", (book_id,))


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
