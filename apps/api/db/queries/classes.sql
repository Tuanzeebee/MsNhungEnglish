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

-- name: ListClassSessions :many
SELECT id, from_pos, to_pos, kind, ended_at FROM class_sessions
WHERE class_id = $1
ORDER BY ended_at DESC, id DESC
LIMIT 30;

-- name: ClassWordCount :one
SELECT (SELECT count(*) FROM vocab_words w WHERE w.set_id = c.vocab_set_id)::int
FROM classes c WHERE c.id = $1 FOR UPDATE;

-- name: RecentSameSession :one
-- The same check ended a moment ago: a retry after a lost response, not a new session.
SELECT EXISTS (SELECT 1 FROM class_sessions
               WHERE class_id = $1 AND from_pos = $2 AND to_pos = $3 AND kind = $4
                 AND ended_at > now() - interval '30 seconds');

-- name: AddClassSession :exec
INSERT INTO class_sessions (class_id, from_pos, to_pos, kind, created_by) VALUES ($1, $2, $3, $4, $5);

-- name: AdvanceClassProgress :exec
UPDATE classes SET progress = GREATEST(progress, sqlc.arg(to_pos)::int) WHERE id = $1;

-- name: ListMyClasses :many
SELECT c.id, c.name, c.vocab_set_id, s.title AS vocab_set_title, c.batch_size, c.progress,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = c.vocab_set_id)::int AS word_count,
       (SELECT count(*) FROM class_members m2 WHERE m2.class_id = c.id)::int AS member_count,
       NOT EXISTS (SELECT 1 FROM class_members m3 WHERE m3.class_id = c.id AND m3.user_id = @user_id) AS visit
FROM classes c
JOIN vocab_sets s ON s.id = c.vocab_set_id
WHERE c.id IN (SELECT m.class_id FROM class_members m WHERE m.user_id = @user_id
               UNION
               SELECT r.to_class_id FROM class_requests r
               WHERE r.user_id = @user_id AND r.kind = 'visit' AND r.status = 'approved' AND r.visit_date = @today::date)
ORDER BY c.name, c.id;

-- name: IsClassMember :one
SELECT EXISTS (SELECT 1 FROM class_members WHERE class_id = $1 AND user_id = $2);

-- name: CanSeeClass :one
-- A member, or a student with a visit approved for today.
SELECT EXISTS (SELECT 1 FROM class_members m WHERE m.class_id = @class_id AND m.user_id = @user_id)
    OR EXISTS (SELECT 1 FROM class_requests r
               WHERE r.to_class_id = @class_id AND r.user_id = @user_id AND r.kind = 'visit'
                 AND r.status = 'approved' AND r.visit_date = @today::date);

-- name: ClassDirectory :many
SELECT id, name FROM classes ORDER BY name, id;

-- name: ClassExists :one
SELECT EXISTS (SELECT 1 FROM classes WHERE id = $1);

-- name: CreateClassRequest :one
INSERT INTO class_requests (user_id, from_class_id, to_class_id, kind, visit_date, message)
VALUES ($1, $2, $3, $4, $5, $6)
RETURNING id;

-- name: ListClassRequests :many
SELECT r.id, r.user_id, u.name AS user_name, r.from_class_id, fc.name AS from_class_name, r.to_class_id,
       tc.name AS to_class_name, r.kind, r.visit_date, r.message, r.status, r.reply, r.created_at, r.decided_at
FROM class_requests r
JOIN users u ON u.id = r.user_id
JOIN classes tc ON tc.id = r.to_class_id
LEFT JOIN classes fc ON fc.id = r.from_class_id
WHERE (sqlc.narg('id')::bigint IS NULL OR r.id = sqlc.narg('id'))
  AND (sqlc.narg('user_id')::bigint IS NULL OR r.user_id = sqlc.narg('user_id'))
  AND (sqlc.narg('status')::text IS NULL OR r.status = sqlc.narg('status')
       OR (sqlc.narg('status') = 'decided' AND r.status <> 'pending'))
ORDER BY r.created_at DESC, r.id DESC
LIMIT 200;

-- name: LockClassRequest :one
SELECT id, user_id, from_class_id, to_class_id, kind, visit_date, status FROM class_requests WHERE id = $1 FOR UPDATE;

-- name: DecideClassRequest :exec
UPDATE class_requests SET status = $2, reply = $3, decided_at = now() WHERE id = $1;

-- name: ListClassSlots :many
SELECT class_id, weekday, start_time, end_time FROM class_slots
WHERE class_id = ANY(@class_ids::bigint[])
ORDER BY class_id, weekday, start_time;

-- name: ClearClassSlots :exec
DELETE FROM class_slots WHERE class_id = $1;

-- name: AddClassSlot :exec
INSERT INTO class_slots (class_id, weekday, start_time, end_time) VALUES ($1, $2, $3, $4);

-- name: GetJoinCode :one
SELECT join_code FROM classes WHERE id = $1;

-- name: SetJoinCode :execrows
UPDATE classes SET join_code = $2 WHERE id = $1;

-- name: ClassIDByJoinCode :one
SELECT id FROM classes WHERE join_code = @code::text;

-- name: ListStudents :many
SELECT id, name, email, created_at, (count(*) OVER ())::int AS total FROM users u
WHERE role = 'student'
  AND (sqlc.arg(pattern)::text = '' OR name ILIKE sqlc.arg(pattern) OR email ILIKE sqlc.arg(pattern))
  AND (sqlc.narg('class_id')::bigint IS NULL
       OR EXISTS (SELECT 1 FROM class_members m WHERE m.user_id = u.id AND m.class_id = sqlc.narg('class_id')))
  AND (NOT sqlc.arg(unassigned)::bool OR NOT EXISTS (SELECT 1 FROM class_members m WHERE m.user_id = u.id))
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(page_size)::int OFFSET sqlc.arg(skip)::int;

-- name: ListClassesOfStudents :many
SELECT m.user_id, c.id, c.name FROM class_members m JOIN classes c ON c.id = m.class_id
WHERE m.user_id = ANY(@user_ids::bigint[])
ORDER BY c.name, c.id;

-- name: MatchStudents :many
SELECT id, email FROM users
WHERE role = 'student' AND (id = ANY(@user_ids::bigint[]) OR email = ANY(@emails::text[]));

-- name: AddClassMembers :execrows
INSERT INTO class_members (class_id, user_id)
SELECT @class_id::bigint, unnest(@user_ids::bigint[]) ON CONFLICT DO NOTHING;
