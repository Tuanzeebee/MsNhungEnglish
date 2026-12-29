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
SELECT s.id, s.title, s.public,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = s.id)::int AS word_count,
       (SELECT count(*) FROM classes c WHERE c.vocab_set_id = s.id)::int AS class_count
FROM vocab_sets s
ORDER BY s.public, s.created_at DESC, s.id DESC;

-- name: CreateDeck :one
INSERT INTO vocab_sets (slug, title, public) VALUES ($1, $2, false) RETURNING id;

-- name: LockDeck :one
SELECT id FROM vocab_sets WHERE id = $1 FOR UPDATE;

-- name: MaxWordPosition :one
SELECT coalesce(max(position), 0)::int FROM vocab_words WHERE set_id = $1;

-- name: ListDeckWords :many
SELECT * FROM vocab_words WHERE set_id = $1 ORDER BY position;

-- name: CountClassesUsingDeck :one
SELECT count(*)::int FROM classes WHERE vocab_set_id = $1;

-- name: DeleteDeck :execrows
DELETE FROM vocab_sets WHERE id = $1;
