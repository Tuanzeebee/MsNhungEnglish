-- The worker no longer reads books with Gemini: name the columns and statuses after what they are.

-- +goose Up
ALTER TABLE import_books RENAME COLUMN auto_gemini TO auto_ai;

ALTER TABLE import_drafts DROP CONSTRAINT import_drafts_status_check;
ALTER TABLE import_drafts DROP CONSTRAINT import_drafts_gemini_action_check;
ALTER TABLE import_drafts RENAME COLUMN gemini_action TO ai_action;
UPDATE import_drafts SET status = 'ai_queued' WHERE status = 'gemini_queued';
UPDATE import_drafts SET status = 'ai_running' WHERE status = 'gemini_running';
ALTER TABLE import_drafts ADD CONSTRAINT import_drafts_status_check CHECK (status IN
  ('queued', 'running', 'ready', 'failed', 'ai_queued', 'ai_running', 'published'));
ALTER TABLE import_drafts ADD CONSTRAINT import_drafts_ai_action_check CHECK (ai_action IN ('fix', 'translate'));

-- +goose Down
ALTER TABLE import_drafts DROP CONSTRAINT import_drafts_ai_action_check;
ALTER TABLE import_drafts DROP CONSTRAINT import_drafts_status_check;
UPDATE import_drafts SET status = 'gemini_running' WHERE status = 'ai_running';
UPDATE import_drafts SET status = 'gemini_queued' WHERE status = 'ai_queued';
ALTER TABLE import_drafts RENAME COLUMN ai_action TO gemini_action;
ALTER TABLE import_drafts ADD CONSTRAINT import_drafts_gemini_action_check CHECK (gemini_action IN ('fix', 'translate'));
ALTER TABLE import_drafts ADD CONSTRAINT import_drafts_status_check CHECK (status IN
  ('queued', 'running', 'ready', 'failed', 'gemini_queued', 'gemini_running', 'published'));

ALTER TABLE import_books RENAME COLUMN auto_ai TO auto_gemini;
