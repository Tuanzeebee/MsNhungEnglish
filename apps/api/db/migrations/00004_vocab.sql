-- +goose Up
CREATE TABLE vocab_sets (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug       text        NOT NULL UNIQUE,
    title      text        NOT NULL,
    icon       text        NOT NULL DEFAULT 'book', -- icon key rendered by the clients
    position   integer     NOT NULL DEFAULT 0,
    is_sample  boolean     NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vocab_words (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    set_id         bigint  NOT NULL REFERENCES vocab_sets (id) ON DELETE CASCADE,
    position       integer NOT NULL,
    word           text    NOT NULL,
    ipa            text    NOT NULL DEFAULT '',
    part_of_speech text    NOT NULL DEFAULT '',
    meaning        text    NOT NULL,
    example        text    NOT NULL DEFAULT '',
    UNIQUE (set_id, position)
);

CREATE TABLE user_known_words (
    user_id    bigint      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    word_id    bigint      NOT NULL REFERENCES vocab_words (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, word_id)
);

-- +goose Down
DROP TABLE user_known_words;
DROP TABLE vocab_words;
DROP TABLE vocab_sets;
