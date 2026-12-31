-- name: ListClasses :many
SELECT c.id, c.name, c.batch_size,
       (SELECT count(*) FROM class_members m WHERE m.class_id = c.id)::int AS member_count
FROM classes c
ORDER BY c.name, c.id;

-- name: GetClass :one
SELECT c.id, c.name, c.batch_size,
       (SELECT count(*) FROM class_members m WHERE m.class_id = c.id)::int AS member_count
FROM classes c
WHERE c.id = $1;

-- name: LockClass :one
SELECT id FROM classes WHERE id = $1 FOR UPDATE;

-- name: ListClassDecks :many
SELECT cs.class_id, cs.vocab_set_id, s.title, s.level, cs.progress,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = cs.vocab_set_id)::int AS word_count
FROM class_vocab_sets cs JOIN vocab_sets s ON s.id = cs.vocab_set_id
WHERE cs.class_id = ANY(@class_ids::bigint[])
ORDER BY cs.class_id, cs.position, cs.vocab_set_id;

-- name: LastCheckedDecks :many
-- The bank of each class's latest normal check.
SELECT DISTINCT ON (class_id) class_id, vocab_set_id FROM class_sessions
WHERE class_id = ANY(@class_ids::bigint[]) AND kind = 'normal'
ORDER BY class_id, ended_at DESC, id DESC;

-- name: DetachOtherDecks :exec
DELETE FROM class_vocab_sets WHERE class_id = @class_id AND NOT vocab_set_id = ANY(@set_ids::bigint[]);

-- name: AttachDecks :execrows
-- Banks that stay keep their mark. Counts the banks that exist.
INSERT INTO class_vocab_sets (class_id, vocab_set_id, position)
SELECT @class_id::bigint, s.id, array_position(@set_ids::bigint[], s.id)::int
FROM vocab_sets s WHERE s.id = ANY(@set_ids::bigint[])
ON CONFLICT (class_id, vocab_set_id) DO UPDATE SET position = EXCLUDED.position;

-- name: LockClassDeck :one
SELECT progress FROM class_vocab_sets WHERE class_id = $1 AND vocab_set_id = $2 FOR UPDATE;

-- name: HasClassDeck :one
SELECT EXISTS (SELECT 1 FROM class_vocab_sets WHERE class_id = $1 AND vocab_set_id = $2);

-- name: SetClassDeckProgress :exec
UPDATE class_vocab_sets SET progress = $3 WHERE class_id = $1 AND vocab_set_id = $2;

-- name: CreateClass :one
INSERT INTO classes (name, batch_size) VALUES ($1, $2) RETURNING id;

-- name: UpdateClass :exec
UPDATE classes SET name = $2, batch_size = $3 WHERE id = $1;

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
SELECT x.id, x.vocab_set_id, s.title AS vocab_set_title, x.from_pos, x.to_pos, x.kind, x.ended_at
FROM class_sessions x LEFT JOIN vocab_sets s ON s.id = x.vocab_set_id
WHERE x.class_id = $1
ORDER BY x.ended_at DESC, x.id DESC
LIMIT 30;

-- name: RecentSameSession :one
-- The same check ended a moment ago: a retry after a lost response, not a new session.
SELECT EXISTS (SELECT 1 FROM class_sessions
               WHERE class_id = @class_id AND vocab_set_id = @vocab_set_id::bigint
                 AND from_pos = @from_pos AND to_pos = @to_pos AND kind = @kind
                 AND ended_at > now() - interval '30 seconds');

-- name: AddClassSession :exec
INSERT INTO class_sessions (class_id, vocab_set_id, from_pos, to_pos, kind, created_by) VALUES ($1, $2, $3, $4, $5, $6);

-- name: ListMyClasses :many
SELECT c.id, c.name, c.batch_size,
       (SELECT count(*) FROM class_members m2 WHERE m2.class_id = c.id)::int AS member_count,
       NOT EXISTS (SELECT 1 FROM class_members m3 WHERE m3.class_id = c.id AND m3.user_id = @user_id) AS visit
FROM classes c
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
