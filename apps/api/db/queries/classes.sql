-- name: ListClasses :many
SELECT c.id, c.name, c.vocab_set_id, s.title AS vocab_set_title, c.batch_size, c.progress,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = c.vocab_set_id)::int AS word_count,
       (SELECT count(*) FROM class_members m WHERE m.class_id = c.id)::int AS member_count
FROM classes c JOIN vocab_sets s ON s.id = c.vocab_set_id
ORDER BY c.name, c.id;

-- name: GetClass :one
SELECT c.id, c.name, c.vocab_set_id, s.title AS vocab_set_title, c.batch_size, c.progress,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = c.vocab_set_id)::int AS word_count,
       (SELECT count(*) FROM class_members m WHERE m.class_id = c.id)::int AS member_count
FROM classes c JOIN vocab_sets s ON s.id = c.vocab_set_id
WHERE c.id = $1;

-- name: LockClass :one
SELECT id FROM classes WHERE id = $1 FOR UPDATE;

-- name: DeckWordCount :one
SELECT (SELECT count(*) FROM vocab_words w WHERE w.set_id = s.id)::int FROM vocab_sets s WHERE s.id = $1;

-- name: CreateClass :one
INSERT INTO classes (name, vocab_set_id, batch_size) VALUES ($1, $2, $3) RETURNING id;

-- name: UpdateClass :exec
UPDATE classes SET name = $2, vocab_set_id = $3, batch_size = $4, progress = $5 WHERE id = $1;

-- name: DeleteClass :execrows
DELETE FROM classes WHERE id = $1;

-- name: AddClassMember :exec
INSERT INTO class_members (class_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: RemoveClassMember :exec
DELETE FROM class_members WHERE class_id = $1 AND user_id = $2;

-- name: ListClassMembers :many
SELECT u.id, u.name, u.email
FROM class_members m JOIN users u ON u.id = m.user_id
WHERE m.class_id = $1
ORDER BY u.name, u.id;

-- name: SearchStudents :many
SELECT id, name, email FROM users
WHERE role = 'student'
  AND (sqlc.arg(pattern)::text = '' OR name ILIKE sqlc.arg(pattern) OR email ILIKE sqlc.arg(pattern))
ORDER BY created_at DESC, id DESC
LIMIT 20;

-- name: ListClassSessions :many
SELECT id, from_pos, to_pos, kind, ended_at FROM class_sessions
WHERE class_id = $1
ORDER BY ended_at DESC, id DESC
LIMIT 30;

-- name: ClassWordCount :one
SELECT (SELECT count(*) FROM vocab_words w WHERE w.set_id = c.vocab_set_id)::int
FROM classes c WHERE c.id = $1 FOR UPDATE;

-- name: AddClassSession :exec
INSERT INTO class_sessions (class_id, from_pos, to_pos, kind, created_by) VALUES ($1, $2, $3, $4, $5);

-- name: AdvanceClassProgress :exec
UPDATE classes SET progress = GREATEST(progress, sqlc.arg(to_pos)::int) WHERE id = $1;

-- name: ListMyClasses :many
SELECT c.id, c.name, c.vocab_set_id, s.title AS vocab_set_title, c.batch_size, c.progress,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = c.vocab_set_id)::int AS word_count,
       (SELECT count(*) FROM class_members m2 WHERE m2.class_id = c.id)::int AS member_count
FROM classes c
JOIN vocab_sets s ON s.id = c.vocab_set_id
JOIN class_members m ON m.class_id = c.id AND m.user_id = $1
ORDER BY c.name, c.id;

-- name: IsClassMember :one
SELECT EXISTS (SELECT 1 FROM class_members WHERE class_id = $1 AND user_id = $2);
