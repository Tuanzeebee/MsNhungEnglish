-- +goose Up
ALTER TABLE vocab_sets  ADD COLUMN public boolean NOT NULL DEFAULT true; -- false = a class word bank
ALTER TABLE vocab_words ADD COLUMN family text    NOT NULL DEFAULT '';   -- "Họ của từ"

CREATE TABLE classes (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name         text    NOT NULL,
    vocab_set_id bigint  NOT NULL REFERENCES vocab_sets (id) ON DELETE RESTRICT,
    batch_size   integer NOT NULL DEFAULT 20 CHECK (batch_size BETWEEN 1 AND 200),
    progress     integer NOT NULL DEFAULT 0 CHECK (progress >= 0), -- position of the last word checked
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX classes_vocab_set_idx ON classes (vocab_set_id);

CREATE TABLE class_members (
    class_id bigint NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
    user_id  bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    added_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (class_id, user_id)
);
CREATE INDEX class_members_user_idx ON class_members (user_id);

CREATE TABLE class_sessions (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    class_id   bigint  NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
    from_pos   integer NOT NULL,
    to_pos     integer NOT NULL CHECK (to_pos >= from_pos),
    kind       text    NOT NULL CHECK (kind IN ('normal', 'makeup')),
    ended_at   timestamptz NOT NULL DEFAULT now(),
    created_by bigint REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX class_sessions_class_idx ON class_sessions (class_id, ended_at DESC);

-- +goose Down
DROP TABLE class_sessions;
DROP TABLE class_members;
DROP TABLE classes;
ALTER TABLE vocab_words DROP COLUMN family;
ALTER TABLE vocab_sets  DROP COLUMN public;
