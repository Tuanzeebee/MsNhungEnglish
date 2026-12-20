-- name: CreateAttempt :one
INSERT INTO attempts (user_id, exam_id, deadline_at, mode, parts)
VALUES ($1, $2, now() + make_interval(mins => sqlc.arg(minutes)::int), sqlc.arg(mode), sqlc.arg(parts))
RETURNING *;

-- name: GetAttempt :one
SELECT a.*, e.title AS exam_title, u.name AS student_name
FROM attempts a
JOIN exams e ON e.id = a.exam_id
JOIN users u ON u.id = a.user_id
WHERE a.id = $1;

-- name: SubmitAttempt :one
UPDATE attempts
SET submitted_at = now(), correct = $2, total = $3
WHERE id = $1 AND submitted_at IS NULL
RETURNING submitted_at;

-- name: CreateAttemptAnswer :exec
INSERT INTO attempt_answers (attempt_id, question_id, option_id, is_correct)
VALUES ($1, $2, $3, $4);

-- name: ListAttemptAnswers :many
SELECT * FROM attempt_answers WHERE attempt_id = $1;

-- name: ListUserAttempts :many
SELECT a.id, a.exam_id, e.title AS exam_title, a.started_at, a.submitted_at, a.correct, a.total
FROM attempts a
JOIN exams e ON e.id = a.exam_id
WHERE a.user_id = $1 AND a.submitted_at IS NOT NULL
ORDER BY a.submitted_at DESC
LIMIT 50;

-- name: ListExamAttempts :many
SELECT a.id, a.user_id AS student_id, u.name AS student_name, u.email AS student_email, a.mode, a.parts,
       a.started_at, a.deadline_at, a.submitted_at, a.correct, a.total
FROM attempts a
JOIN users u ON u.id = a.user_id
WHERE a.exam_id = $1 AND u.role = 'student'
ORDER BY a.started_at DESC, a.id DESC
LIMIT 500;
