-- +goose Up
-- The word bank the teacher picked the file in, offered first when the result is saved. NULL = a new bank.
ALTER TABLE vocab_imports ADD COLUMN set_id bigint REFERENCES vocab_sets (id) ON DELETE SET NULL;

-- +goose Down
ALTER TABLE vocab_imports DROP COLUMN set_id;
