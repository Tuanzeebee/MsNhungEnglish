-- +goose Up
-- Placement-test registrations from the website form.
CREATE TABLE leads (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       text        NOT NULL,
    phone      text        NOT NULL,
    email      text,
    goal       text,
    exam_id    bigint REFERENCES exams (id) ON DELETE SET NULL,
    consent    boolean     NOT NULL CHECK (consent),
    source     text        NOT NULL DEFAULT 'web',
    created_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE leads;
