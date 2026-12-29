-- +goose Up
-- The look a student picked for the web app. The allowed values live in internal/user, so adding a
-- background needs no migration.
ALTER TABLE users
    ADD COLUMN theme      text NOT NULL DEFAULT 'atlas',
    ADD COLUMN background text NOT NULL DEFAULT 'default';

-- Unmarking a word keeps the row: created_at stays the day it was first learned (XP, streak),
-- and marking it again earns nothing.
ALTER TABLE user_known_words ADD COLUMN removed_at timestamptz;

-- +goose Down
DELETE FROM user_known_words WHERE removed_at IS NOT NULL;
ALTER TABLE user_known_words DROP COLUMN removed_at;
ALTER TABLE users
    DROP COLUMN background,
    DROP COLUMN theme;
