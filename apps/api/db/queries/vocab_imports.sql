-- name: CreateVocabImport :one
INSERT INTO vocab_imports (file_name, file_key, created_by, set_id) VALUES ($1, $2, $3, $4) RETURNING *;

-- name: ListVocabImports :many
SELECT id, file_name, status, done, total, jsonb_array_length(words)::int AS word_count, error, created_at, set_id
FROM vocab_imports ORDER BY id DESC LIMIT 50;

-- name: GetVocabImport :one
SELECT * FROM vocab_imports WHERE id = $1;

-- name: DeleteVocabImport :execrows
DELETE FROM vocab_imports WHERE id = $1;
