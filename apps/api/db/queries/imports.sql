-- name: CreateImportBook :one
INSERT INTO import_books (title, kind, auto_ai, files, created_by)
VALUES (@title, @kind, @auto_ai, @files, @created_by)
RETURNING *;

-- name: ListImportBooks :many
SELECT * FROM import_books ORDER BY id DESC LIMIT 100;

-- name: GetImportBook :one
SELECT * FROM import_books WHERE id = $1;

-- name: DeleteImportBook :execrows
DELETE FROM import_books WHERE id = $1;

-- name: ListBookDrafts :many
SELECT id, test_no, status, progress, jsonb_array_length(flags)::int AS flag_count, error, exam_id
FROM import_drafts WHERE book_id = $1 ORDER BY test_no;

-- name: ListCleanDraftIDs :many
SELECT id FROM import_drafts
WHERE book_id = $1 AND status = 'ready' AND draft IS NOT NULL AND flags = '[]'::jsonb
ORDER BY test_no;

-- name: GetImportDraft :one
SELECT * FROM import_drafts WHERE id = $1;

-- name: SaveImportDraft :execrows
UPDATE import_drafts SET draft = @draft, flags = @flags, updated_at = now()
WHERE id = @id AND status IN ('ready', 'failed');

-- name: SetImportDraftContent :execrows
UPDATE import_drafts SET draft = @draft, updated_at = now()
WHERE id = @id AND status IN ('ready', 'failed');

-- name: RetryImportDraft :execrows
UPDATE import_drafts SET status = 'queued', progress = 0, error = NULL, ai_action = NULL,
  heartbeat_at = NULL, updated_at = now()
WHERE id = $1 AND status IN ('ready', 'failed');

-- name: QueueAI :execrows
UPDATE import_drafts SET status = 'ai_queued', ai_action = @action, error = NULL, updated_at = now()
WHERE id = @id AND status = 'ready';

-- name: ClaimPublish :execrows
UPDATE import_drafts SET status = 'published', updated_at = now()
WHERE id = $1 AND status = 'ready';

-- name: SetPublishedExam :exec
UPDATE import_drafts SET exam_id = @exam_id WHERE id = @id;

-- name: UnclaimPublish :exec
UPDATE import_drafts SET status = 'ready' WHERE id = $1 AND status = 'published' AND exam_id IS NULL;
