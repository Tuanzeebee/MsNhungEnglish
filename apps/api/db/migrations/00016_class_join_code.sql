-- +goose Up
-- The code students type (or open as a link) to join a class by themselves. NULL = joining by code is off.
ALTER TABLE classes ADD COLUMN join_code text UNIQUE;

-- +goose Down
ALTER TABLE classes DROP COLUMN join_code;
