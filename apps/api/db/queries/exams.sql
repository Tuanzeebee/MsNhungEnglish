-- name: ListExams :many
SELECT e.id, e.title, e.skill, e.level, e.minutes, e.cover, e.published, e.is_sample, e.created_at,
       e.visibility, e.audio_url, e.price_vnd, e.sale_blurb, e.pdf_url,
       (SELECT count(*) FROM questions q WHERE q.exam_id = e.id)::int AS question_count,
       (SELECT count(*) FROM attempts a WHERE a.exam_id = e.id AND a.submitted_at IS NOT NULL)::int AS attempt_count
FROM exams e
WHERE e.deleted_at IS NULL AND (e.published OR sqlc.arg(include_unpublished)::boolean)
  AND (e.visibility = 'public' OR sqlc.arg(signed_in)::boolean)
  AND (e.price_vnd = 0 OR sqlc.arg(include_unpublished)::boolean) -- paid exams are listed by /v1/shop
ORDER BY e.created_at DESC, e.id DESC;

-- name: GetExam :one
SELECT e.id, e.title, e.skill, e.level, e.minutes, e.cover, e.published, e.is_sample, e.created_at,
       e.visibility, e.audio_url, e.price_vnd, e.sale_blurb, e.pdf_url,
       (SELECT count(*) FROM questions q WHERE q.exam_id = e.id)::int AS question_count,
       (SELECT count(*) FROM attempts a WHERE a.exam_id = e.id AND a.submitted_at IS NOT NULL)::int AS attempt_count
FROM exams e
WHERE e.id = $1 AND e.deleted_at IS NULL;

-- name: ListSampleExamTitles :many
SELECT title FROM exams WHERE is_sample AND deleted_at IS NULL;

-- name: ListSectionsByExam :many
SELECT * FROM exam_sections WHERE exam_id = $1 ORDER BY position;

-- name: ListQuestionsByExam :many
SELECT * FROM questions WHERE exam_id = $1 ORDER BY position;

-- name: ListOptionsByExam :many
SELECT o.*
FROM options o
JOIN questions q ON q.id = o.question_id
WHERE q.exam_id = $1
ORDER BY q.position, o.position;

-- name: CreateExam :one
INSERT INTO exams (title, skill, level, minutes, cover, published, is_sample, created_by, visibility, audio_url,
                   price_vnd, sale_blurb, pdf_url)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
RETURNING id;

-- name: UpdateExam :execrows
UPDATE exams
SET title = $2, skill = $3, level = $4, minutes = $5, cover = $6, published = $7, visibility = $8, audio_url = $9,
    price_vnd = $10, sale_blurb = $11, pdf_url = $12, updated_at = now()
WHERE id = $1 AND deleted_at IS NULL;

-- name: SoftDeleteExam :execrows
UPDATE exams SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL;

-- name: DeleteExamSections :exec
DELETE FROM exam_sections WHERE exam_id = $1;

-- name: CreateSection :one
INSERT INTO exam_sections (exam_id, position, passage, audio_url, part, image_urls, audio_start_ms, audio_end_ms, transcript)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING id;

-- name: CreateQuestion :one
INSERT INTO questions (exam_id, section_id, position, number, prompt, explanation)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id;

-- name: CreateOption :exec
INSERT INTO options (question_id, position, content, is_correct)
VALUES ($1, $2, $3, $4);
