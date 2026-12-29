-- A teacher's own exam (any subject, any number of questions) read from a PDF or images: kind 'custom'.

-- +goose Up
ALTER TABLE import_books DROP CONSTRAINT import_books_kind_check;
ALTER TABLE import_books ADD CONSTRAINT import_books_kind_check
  CHECK (kind IN ('book', 'reading', 'listening', 'custom'));

-- +goose Down
UPDATE import_books SET kind = 'book' WHERE kind = 'custom';
ALTER TABLE import_books DROP CONSTRAINT import_books_kind_check;
ALTER TABLE import_books ADD CONSTRAINT import_books_kind_check
  CHECK (kind IN ('book', 'reading', 'listening'));
