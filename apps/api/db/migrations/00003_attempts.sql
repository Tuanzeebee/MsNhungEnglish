-- +goose Up
CREATE TABLE attempts (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    exam_id      bigint      NOT NULL REFERENCES exams (id),
    started_at   timestamptz NOT NULL DEFAULT now(),
    deadline_at  timestamptz NOT NULL,
    submitted_at timestamptz,
    correct      integer,
    total        integer
);
CREATE INDEX attempts_user_idx ON attempts (user_id, started_at DESC);
CREATE INDEX attempts_exam_idx ON attempts (exam_id) WHERE submitted_at IS NOT NULL;

CREATE TABLE attempt_answers (
    attempt_id  bigint  NOT NULL REFERENCES attempts (id) ON DELETE CASCADE,
    question_id bigint  NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
    option_id   bigint REFERENCES options (id) ON DELETE SET NULL,
    is_correct  boolean NOT NULL,
    PRIMARY KEY (attempt_id, question_id)
);

-- +goose Down
DROP TABLE attempt_answers;
DROP TABLE attempts;
