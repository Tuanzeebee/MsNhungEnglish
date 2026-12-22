-- name: ListShowcase :many
SELECT * FROM showcase_items WHERE kind = $1 ORDER BY position, id;

-- name: GetShowcaseItem :one
SELECT * FROM showcase_items WHERE id = $1;

-- name: CreateShowcaseItem :one
-- A new result goes first (the home page shows only the first ones), a new program or teacher last.
INSERT INTO showcase_items (kind, position, name, subtitle, image_url, note, achievement, certificate, education, experience, score, exam)
SELECT sqlc.arg(kind)::text,
       CASE WHEN sqlc.arg(kind)::text = 'student' THEN COALESCE(min(position), 1) - 1 ELSE COALESCE(max(position), 0) + 1 END,
       sqlc.arg(name)::text, sqlc.arg(subtitle)::text, sqlc.arg(image_url)::text, sqlc.arg(note)::text,
       sqlc.arg(achievement)::text, sqlc.arg(certificate)::text, sqlc.arg(education)::text, sqlc.arg(experience)::text,
       sqlc.arg(score)::text, sqlc.arg(exam)::text
FROM showcase_items WHERE kind = sqlc.arg(kind)::text
RETURNING *;

-- name: UpdateShowcaseItem :one
UPDATE showcase_items
SET name = $2, subtitle = $3, image_url = $4, note = $5, achievement = $6, certificate = $7, education = $8,
    experience = $9, score = $10, exam = $11
WHERE id = $1
RETURNING *;

-- name: DeleteShowcaseItem :one
DELETE FROM showcase_items WHERE id = $1 RETURNING image_url;

-- name: OrderShowcase :exec
UPDATE showcase_items SET position = array_position(@ids::bigint[], id)
WHERE kind = @kind AND id = ANY(@ids::bigint[]);

-- name: ShowcaseImageUsed :one
SELECT EXISTS (SELECT 1 FROM showcase_items WHERE image_url = $1);
