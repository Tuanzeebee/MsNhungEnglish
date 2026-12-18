-- What the teacher uploaded: a whole book, or one half (Reading / Listening) of a test as loose files.

-- +goose Up
ALTER TABLE import_books ADD COLUMN kind text NOT NULL DEFAULT 'book'
  CHECK (kind IN ('book', 'reading', 'listening'));

-- +goose Down
ALTER TABLE import_books DROP COLUMN kind;
