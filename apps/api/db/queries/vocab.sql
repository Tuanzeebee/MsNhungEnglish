-- name: ListVocabSets :many
SELECT * FROM vocab_sets ORDER BY position, id;

-- name: ListVocabWords :many
SELECT * FROM vocab_words ORDER BY set_id, position;

-- name: GetVocabSetIDBySlug :one
SELECT id FROM vocab_sets WHERE slug = $1;

-- name: CreateVocabSet :one
INSERT INTO vocab_sets (slug, title, icon, position, is_sample)
VALUES ($1, $2, $3, $4, $5)
RETURNING id;

-- name: CreateVocabWord :exec
INSERT INTO vocab_words (set_id, position, word, ipa, part_of_speech, meaning, example)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: ListKnownWordIDs :many
SELECT word_id FROM user_known_words WHERE user_id = $1 ORDER BY word_id;

-- name: DeleteKnownWords :exec
DELETE FROM user_known_words WHERE user_id = $1;

-- name: AddKnownWords :exec
INSERT INTO user_known_words (user_id, word_id)
SELECT sqlc.arg(user_id)::bigint, w.id
FROM vocab_words w
WHERE w.id = ANY (sqlc.arg(word_ids)::bigint[])
ON CONFLICT DO NOTHING;
