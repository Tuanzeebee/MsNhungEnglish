-- +goose Up
CREATE TABLE exams (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title      text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    skill      text        NOT NULL CHECK (skill IN ('Grammar', 'Vocabulary', 'Reading', 'Listening', 'Writing')),
    level      text        NOT NULL CHECK (level IN ('Cơ bản', 'Trung cấp', 'Nâng cao')),
    minutes    integer     NOT NULL CHECK (minutes BETWEEN 1 AND 300),
    cover      text        NOT NULL DEFAULT 'blue' CHECK (cover IN ('mint', 'blue', 'peach', 'cream')),
    published  boolean     NOT NULL DEFAULT true,
    is_sample  boolean     NOT NULL DEFAULT false,
    created_by bigint REFERENCES users (id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    -- Soft delete keeps students' attempt history intact.
    deleted_at timestamptz
);
CREATE INDEX exams_list_idx ON exams (created_at DESC) WHERE deleted_at IS NULL;

-- A section groups questions that share a reading passage and/or an audio file.
CREATE TABLE exam_sections (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    exam_id   bigint  NOT NULL REFERENCES exams (id) ON DELETE CASCADE,
    position  integer NOT NULL,
    passage   text,
    audio_url text,
    UNIQUE (exam_id, position)
);

CREATE TABLE questions (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    exam_id     bigint  NOT NULL REFERENCES exams (id) ON DELETE CASCADE,
    section_id  bigint  NOT NULL REFERENCES exam_sections (id) ON DELETE CASCADE,
    position    integer NOT NULL, -- 1-based, unique within the exam
    prompt      text    NOT NULL,
    explanation text    NOT NULL DEFAULT '',
    UNIQUE (exam_id, position)
);

CREATE TABLE options (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    question_id bigint  NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
    position    integer NOT NULL,
    content     text    NOT NULL,
    is_correct  boolean NOT NULL DEFAULT false,
    UNIQUE (question_id, position)
);
-- At most one correct option per question (the API also requires exactly one).
CREATE UNIQUE INDEX options_one_correct_idx ON options (question_id) WHERE is_correct;

-- +goose Down
DROP TABLE options;
DROP TABLE questions;
DROP TABLE exam_sections;
DROP TABLE exams;
