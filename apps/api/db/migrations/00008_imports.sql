-- +goose Up
-- ETS book import queue. The API inserts books; the ocr-worker claims rows with
-- FOR UPDATE SKIP LOCKED and reclaims running rows whose heartbeat is older than 10 minutes.
CREATE TABLE import_books (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title        text NOT NULL,
  status       text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'ready', 'failed')),
  auto_gemini  boolean NOT NULL DEFAULT false,
  files        jsonb NOT NULL,              -- [{path, key, size}] + worker adds sha256, kind, test_no
  unrecognized jsonb NOT NULL DEFAULT '[]', -- paths the classifier could not place
  error        text,
  created_by   bigint REFERENCES users ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  heartbeat_at timestamptz
);

CREATE TABLE import_drafts (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  book_id       bigint NOT NULL REFERENCES import_books ON DELETE CASCADE,
  test_no       integer NOT NULL,
  status        text NOT NULL DEFAULT 'queued' CHECK (status IN
                  ('queued', 'running', 'ready', 'failed', 'gemini_queued', 'gemini_running', 'published')),
  gemini_action text CHECK (gemini_action IN ('fix', 'translate')),
  progress      integer NOT NULL DEFAULT 0,
  draft         jsonb,                     -- {exam: ExamInput, sources: [...]}
  flags         jsonb NOT NULL DEFAULT '[]',
  notes         jsonb NOT NULL DEFAULT '[]',
  error         text,
  heartbeat_at  timestamptz,
  exam_id       bigint REFERENCES exams ON DELETE SET NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (book_id, test_no)
);

-- +goose Down
DROP TABLE import_drafts;
DROP TABLE import_books;
