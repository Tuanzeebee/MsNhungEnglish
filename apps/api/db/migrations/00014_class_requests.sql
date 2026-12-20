-- +goose Up
-- A student asks to visit another class for one day or to move to it for good; the teacher decides.
CREATE TABLE class_requests (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       bigint NOT NULL REFERENCES users (id)   ON DELETE CASCADE,
    from_class_id bigint REFERENCES classes (id)          ON DELETE SET NULL,
    to_class_id   bigint NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
    kind          text   NOT NULL CHECK (kind IN ('visit', 'transfer')),
    visit_date    date,
    message       text   NOT NULL DEFAULT '',
    status        text   NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    reply         text   NOT NULL DEFAULT '',
    created_at    timestamptz NOT NULL DEFAULT now(),
    decided_at    timestamptz,
    CHECK (kind <> 'visit' OR visit_date IS NOT NULL)
);
-- One pending request per (student, target class).
CREATE UNIQUE INDEX class_requests_pending_idx ON class_requests (user_id, to_class_id) WHERE status = 'pending';
CREATE INDEX class_requests_status_idx ON class_requests (status, created_at DESC);

-- +goose Down
DROP TABLE class_requests;
