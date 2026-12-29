-- +goose Up
-- The number printed in the book (TOEIC: 1-200). NULL for exams numbered by position.
ALTER TABLE questions
    ADD COLUMN number integer CHECK (number BETWEEN 1 AND 200);

-- +goose Down
ALTER TABLE questions
    DROP COLUMN number;
