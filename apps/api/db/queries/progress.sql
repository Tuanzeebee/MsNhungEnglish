-- Days are Vietnamese days. attempt_answers is not used: its rows go when a teacher saves the exam again.

-- name: ListExamDays :many
SELECT (submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, exam_id,
       max(correct)::int AS best, count(*)::int AS submissions
FROM attempts
WHERE user_id = $1 AND submitted_at IS NOT NULL AND correct IS NOT NULL
GROUP BY 1, 2;

-- name: ListWordDays :many
SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, count(*)::int AS words
FROM user_known_words
WHERE user_id = $1
GROUP BY 1;
