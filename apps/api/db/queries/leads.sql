-- name: CreateLead :one
INSERT INTO leads (name, phone, email, goal, exam_id, consent, source)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id, created_at;

-- name: ExamExists :one
SELECT EXISTS (SELECT 1 FROM exams WHERE id = $1 AND deleted_at IS NULL);
