-- +goose Up
-- Vocabulary files (PDF, Word) waiting for or read by the AI (apps/ocr-worker). Words go into a bank only when the
-- teacher saves them.
CREATE TABLE vocab_imports (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    file_name    text        NOT NULL,
    file_key     text        NOT NULL,
    status       text        NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'ready', 'failed')),
    done         integer     NOT NULL DEFAULT 0,    -- pages (PDF) or parts (Word) read
    total        integer     NOT NULL DEFAULT 0,    -- 0 = not opened yet
    words        jsonb       NOT NULL DEFAULT '[]', -- [{word, …, ai: [names of the fields the model wrote]}]
    notes        jsonb       NOT NULL DEFAULT '[]', -- Vietnamese warnings, e.g. a page that could not be read
    error        text,
    created_by   bigint REFERENCES users (id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    heartbeat_at timestamptz
);

-- +goose Down
DROP TABLE vocab_imports;
