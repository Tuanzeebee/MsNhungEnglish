-- name: ListVocabSets :many
SELECT * FROM vocab_sets WHERE public ORDER BY position, id;

-- name: ListVocabWords :many
SELECT w.* FROM vocab_words w JOIN vocab_sets s ON s.id = w.set_id
WHERE s.public
ORDER BY w.set_id, w.position;

-- name: GetVocabSetIDBySlug :one
SELECT id FROM vocab_sets WHERE slug = $1;

-- name: CreateVocabSet :one
INSERT INTO vocab_sets (slug, title, icon, position, is_sample)
VALUES ($1, $2, $3, $4, $5)
RETURNING id;

-- name: CreateVocabWord :exec
INSERT INTO vocab_words (set_id, position, word, ipa, part_of_speech, meaning, example, family)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: ListKnownWordIDs :many
SELECT word_id FROM user_known_words WHERE user_id = $1 AND removed_at IS NULL ORDER BY word_id;

-- name: UnmarkKnownWords :exec
-- Everything that is not in the new list. The rows stay: see migration 00019.
UPDATE user_known_words SET removed_at = now()
WHERE user_id = sqlc.arg(user_id) AND removed_at IS NULL
  AND NOT word_id = ANY (sqlc.arg(word_ids)::bigint[]);

-- name: AddKnownWords :exec
INSERT INTO user_known_words (user_id, word_id)
SELECT sqlc.arg(user_id)::bigint, w.id
FROM vocab_words w
WHERE w.id = ANY (sqlc.arg(word_ids)::bigint[])
ON CONFLICT (user_id, word_id) DO UPDATE SET removed_at = NULL
WHERE user_known_words.removed_at IS NOT NULL;

-- name: ListDecks :many
SELECT s.id, s.title, s.level, s.public,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = s.id)::int AS word_count,
       (SELECT count(*) FROM class_vocab_sets c WHERE c.vocab_set_id = s.id)::int AS class_count
FROM vocab_sets s
WHERE NOT s.is_sample
ORDER BY s.created_at DESC, s.id DESC;

-- name: CreateDeck :one
INSERT INTO vocab_sets (slug, title, level, public) VALUES ($1, $2, $3, false) RETURNING id;

-- name: UpdateDeck :execrows
UPDATE vocab_sets SET title = $2, level = $3, public = $4 WHERE id = $1 AND NOT is_sample;

-- name: LockDeck :one
-- NO KEY: a check that ends at the same time only needs the bank to exist (its foreign key), and must not deadlock.
SELECT id FROM vocab_sets WHERE id = $1 AND NOT is_sample FOR NO KEY UPDATE;

-- name: MaxWordPosition :one
SELECT coalesce(max(position), 0)::int FROM vocab_words WHERE set_id = $1;

-- name: CountDeckWords :one
SELECT count(*)::int FROM vocab_words WHERE set_id = $1;

-- name: ListDeckWords :many
SELECT * FROM vocab_words WHERE set_id = $1 ORDER BY position;

-- name: CountClassesUsingDeck :one
SELECT count(*)::int FROM class_vocab_sets WHERE vocab_set_id = $1;

-- name: DeleteDeck :execrows
DELETE FROM vocab_sets WHERE id = $1;

-- name: GetDeck :one
SELECT s.id, s.title, s.level, s.public,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = s.id)::int AS word_count,
       (SELECT count(*) FROM class_vocab_sets c WHERE c.vocab_set_id = s.id)::int AS class_count
FROM vocab_sets s WHERE s.id = $1 AND NOT s.is_sample;

-- name: CountWordsOfDeck :one
SELECT count(*)::int FROM vocab_words WHERE set_id = @set_id AND id = ANY(@ids::bigint[]);

-- name: UpdateVocabWord :exec
UPDATE vocab_words SET word = $2, ipa = $3, part_of_speech = $4, meaning = $5, example = $6, family = $7 WHERE id = $1;

-- name: ShiftClassProgress :exec
-- Before the words go: every class on this bank loses as many steps as words it had passed.
UPDATE class_vocab_sets c SET progress = c.progress - (
    SELECT count(*) FROM vocab_words w WHERE w.id = ANY(@ids::bigint[]) AND w.position <= c.progress)::int
WHERE c.vocab_set_id = @set_id;

-- name: ShiftClassSessions :exec
-- Same for the history, so "Buổi trước" still opens the same words. A range that is gone keeps its line.
UPDATE class_sessions s
SET to_pos = GREATEST(s.to_pos - d.upto, 1), from_pos = LEAST(s.from_pos - d.before, GREATEST(s.to_pos - d.upto, 1))
FROM (SELECT x.id, (count(*) FILTER (WHERE w.position <= x.to_pos))::int AS upto,
             (count(*) FILTER (WHERE w.position < x.from_pos))::int AS before
      FROM class_sessions x
      JOIN vocab_words w ON w.set_id = x.vocab_set_id AND w.id = ANY(@ids::bigint[])
      WHERE x.vocab_set_id = @set_id::bigint
      GROUP BY x.id) d
WHERE d.id = s.id;

-- name: DeleteVocabWords :exec
DELETE FROM vocab_words WHERE set_id = @set_id AND id = ANY(@ids::bigint[]);

-- name: NegateWordPositions :exec
-- UNIQUE (set_id, position) is checked row by row: move out of the way first, then number again.
UPDATE vocab_words SET position = -position WHERE set_id = $1;

-- name: RenumberWords :exec
UPDATE vocab_words w SET position = n.n
FROM (SELECT x.id, (row_number() OVER (ORDER BY x.position DESC))::int AS n FROM vocab_words x WHERE x.set_id = $1) n
WHERE n.id = w.id;
