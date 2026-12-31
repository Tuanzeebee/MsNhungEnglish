-- +goose Up
ALTER TABLE vocab_sets ADD COLUMN level text NOT NULL DEFAULT ''
    CHECK (level IN ('', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')); -- '' = not set

-- The word banks a class studies, each with its own mark.
CREATE TABLE class_vocab_sets (
    class_id     bigint  NOT NULL REFERENCES classes (id) ON DELETE CASCADE,
    vocab_set_id bigint  NOT NULL REFERENCES vocab_sets (id) ON DELETE RESTRICT,
    position     integer NOT NULL,                                 -- the order the class lists them in
    progress     integer NOT NULL DEFAULT 0 CHECK (progress >= 0), -- position of the last word checked
    PRIMARY KEY (class_id, vocab_set_id)
);
CREATE INDEX class_vocab_sets_set_idx ON class_vocab_sets (vocab_set_id);
INSERT INTO class_vocab_sets (class_id, vocab_set_id, position, progress)
SELECT id, vocab_set_id, 1, progress FROM classes;

-- The bank a check was about. NULL = that bank was deleted since.
ALTER TABLE class_sessions ADD COLUMN vocab_set_id bigint REFERENCES vocab_sets (id) ON DELETE SET NULL;
UPDATE class_sessions s SET vocab_set_id = c.vocab_set_id FROM classes c WHERE c.id = s.class_id;

ALTER TABLE classes DROP COLUMN vocab_set_id, DROP COLUMN progress;

-- +goose Down
-- Loses data: a class keeps only its first bank (or, without one, gets the oldest bank there is), and the history of
-- the other banks goes because its word numbers would point into the wrong bank.
ALTER TABLE classes
    ADD COLUMN vocab_set_id bigint REFERENCES vocab_sets (id) ON DELETE RESTRICT,
    ADD COLUMN progress integer NOT NULL DEFAULT 0 CHECK (progress >= 0);
UPDATE classes c SET vocab_set_id = f.vocab_set_id, progress = f.progress
FROM (SELECT DISTINCT ON (class_id) class_id, vocab_set_id, progress
      FROM class_vocab_sets ORDER BY class_id, position, vocab_set_id) f
WHERE f.class_id = c.id;
UPDATE classes SET vocab_set_id = (SELECT min(id) FROM vocab_sets) WHERE vocab_set_id IS NULL;
ALTER TABLE classes ALTER COLUMN vocab_set_id SET NOT NULL;
CREATE INDEX classes_vocab_set_idx ON classes (vocab_set_id);
DELETE FROM class_sessions s USING classes c
WHERE c.id = s.class_id AND s.vocab_set_id IS DISTINCT FROM c.vocab_set_id;
ALTER TABLE class_sessions DROP COLUMN vocab_set_id;
DROP TABLE class_vocab_sets;
ALTER TABLE vocab_sets DROP COLUMN level;
