-- name: OwnsExam :one
SELECT EXISTS (
    SELECT 1 FROM exam_order_exams oe JOIN exam_orders o ON o.id = oe.order_id
    WHERE o.user_id = $1 AND oe.exam_id = $2 AND o.status = 'paid'
);

-- name: ExamHasBuyers :one
-- A pending order counts while it can still be paid from the checkout page.
SELECT EXISTS (
    SELECT 1 FROM exam_order_exams oe JOIN exam_orders o ON o.id = oe.order_id
    WHERE oe.exam_id = $1 AND (o.status = 'paid' OR (o.status = 'pending' AND o.expires_at > now()))
);

-- name: ListShopExams :many
-- Never select links here: this is what visitors see.
SELECT e.id, e.title, e.skill, e.level, e.minutes, e.cover, e.price_vnd, e.sale_blurb,
       (e.pdf_url IS NOT NULL)::boolean AS has_pdf,
       (SELECT count(*) FROM questions q WHERE q.exam_id = e.id)::int AS question_count
FROM exams e
WHERE e.deleted_at IS NULL AND e.published AND e.price_vnd > 0
ORDER BY e.created_at DESC, e.id DESC;

-- name: ExamsForCart :many
SELECT id, title, price_vnd, (deleted_at IS NULL AND published AND price_vnd > 0)::boolean AS on_sale
FROM exams WHERE id = ANY(sqlc.arg(ids)::bigint[]);

-- name: OwnedExamIDs :many
SELECT DISTINCT oe.exam_id
FROM exam_order_exams oe JOIN exam_orders o ON o.id = oe.order_id
WHERE o.user_id = $1 AND o.status = 'paid';

-- name: ListPurchases :many
SELECT e.id, e.title, e.skill, e.level, e.minutes, e.cover,
       (SELECT count(*) FROM questions q WHERE q.exam_id = e.id)::int AS question_count,
       (e.pdf_url IS NOT NULL)::boolean AS has_pdf,
       (e.audio_url IS NOT NULL OR EXISTS (SELECT 1 FROM exam_sections s WHERE s.exam_id = e.id AND s.audio_url IS NOT NULL))::boolean AS has_audio
FROM exams e
JOIN (SELECT oe.exam_id, max(o.paid_at) AS paid_at
      FROM exam_order_exams oe JOIN exam_orders o ON o.id = oe.order_id
      WHERE o.user_id = $1 AND o.status = 'paid'
      GROUP BY oe.exam_id) p ON p.exam_id = e.id
WHERE e.deleted_at IS NULL
ORDER BY p.paid_at DESC NULLS LAST, e.id DESC;

-- name: LockUser :exec
-- One checkout at a time per student.
SELECT id FROM users WHERE id = $1 FOR UPDATE;

-- name: LiveOrder :one
SELECT * FROM exam_orders WHERE user_id = $1 AND status = 'pending' AND expires_at > now()
ORDER BY id DESC LIMIT 1;

-- name: ExpireOrders :exec
-- Money sent to an expired order still opens it; it only stops waiting (and gives its discount code back).
UPDATE exam_orders SET expires_at = now() WHERE user_id = $1 AND status = 'pending' AND expires_at > now();

-- name: CreateOrder :one
INSERT INTO exam_orders (code, user_id, subtotal_vnd, discount_vnd, total_vnd, coupon_id, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, now() + interval '24 hours')
RETURNING *;

-- name: CreateOrderLine :exec
INSERT INTO exam_order_lines (order_id, position, exam_id, bundle_id, title, price_vnd)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: AddOrderExams :exec
INSERT INTO exam_order_exams (order_id, exam_id)
SELECT sqlc.arg(order_id)::bigint, unnest(sqlc.arg(exam_ids)::bigint[]);

-- name: GetOrder :one
SELECT * FROM exam_orders WHERE code = $1;

-- name: ListUserOrders :many
SELECT * FROM exam_orders WHERE user_id = $1 ORDER BY id DESC LIMIT 100;

-- name: OrderLines :many
SELECT * FROM exam_order_lines WHERE order_id = ANY(sqlc.arg(order_ids)::bigint[]) ORDER BY order_id, position;

-- name: OrderExams :many
SELECT oe.order_id, oe.exam_id, e.title
FROM exam_order_exams oe JOIN exams e ON e.id = oe.exam_id
WHERE oe.order_id = ANY(sqlc.arg(order_ids)::bigint[]) ORDER BY oe.order_id, oe.exam_id;

-- name: StoreTransaction :one
-- No row when SePay sends the same transaction again.
INSERT INTO bank_transactions (sepay_id, amount_vnd, content, account, reference, bank_time, status)
VALUES ($1, $2, $3, $4, $5, $6, 'review')
ON CONFLICT (sepay_id) DO NOTHING
RETURNING id;

-- name: LockOrder :one
SELECT * FROM exam_orders WHERE id = $1 FOR UPDATE;

-- name: SettleTransaction :exec
UPDATE bank_transactions SET order_id = $2, status = $3, reason = $4 WHERE id = $1;

-- name: OrderBlocker :one
-- Why paying this order would give the student nothing new, or something that is gone ('' = fine).
SELECT (CASE
    WHEN bool_or(e.deleted_at IS NOT NULL) THEN 'exam_deleted'
    WHEN bool_and(EXISTS (
        SELECT 1 FROM exam_order_exams x JOIN exam_orders p ON p.id = x.order_id
        WHERE x.exam_id = oe.exam_id AND p.user_id = o.user_id AND p.status = 'paid')) THEN 'already_owned'
    ELSE '' END)::text AS reason
FROM exam_orders o
JOIN exam_order_exams oe ON oe.order_id = o.id
JOIN exams e ON e.id = oe.exam_id
WHERE o.id = $1;

-- name: PayOrder :exec
UPDATE exam_orders SET status = 'paid', paid_at = now(), confirmed_by = $2, note = $3 WHERE id = $1;

-- name: ListAllOrders :many
SELECT sqlc.embed(o), u.name AS buyer_name, u.email AS buyer_email, s.name AS staff_name
FROM exam_orders o
JOIN users u ON u.id = o.user_id
LEFT JOIN users s ON s.id = o.confirmed_by
WHERE (sqlc.arg(status)::text = '' OR o.status = sqlc.arg(status)::text)
  AND (sqlc.arg(q)::text = '' OR position(upper(sqlc.arg(q)::text) IN o.code) > 0 OR position(lower(sqlc.arg(q)::text) IN lower(u.email)) > 0)
ORDER BY o.id DESC
LIMIT 200;

-- name: RefundOrder :exec
-- Keeps who opened the order by hand, if anyone did, in the note.
UPDATE exam_orders o
SET status = 'refunded', refunded_at = now(), confirmed_by = sqlc.arg(staff_id)::bigint,
    note = concat_ws(E'\n', (SELECT u.name || ' xác nhận: ' || o.note FROM users u WHERE u.id = o.confirmed_by), 'Hoàn tiền: ' || sqlc.arg(note)::text)
WHERE o.id = sqlc.arg(id);

-- name: ListTransactions :many
SELECT t.*, o.code AS order_code, s.name AS staff_name
FROM bank_transactions t
LEFT JOIN exam_orders o ON o.id = t.order_id
LEFT JOIN users s ON s.id = t.resolved_by
WHERE sqlc.arg(status)::text = '' OR t.status = sqlc.arg(status)::text
ORDER BY t.id DESC
LIMIT 200;

-- name: LockTransaction :one
SELECT * FROM bank_transactions WHERE id = $1 FOR UPDATE;

-- name: ResolveTransaction :exec
UPDATE bank_transactions SET status = 'resolved', order_id = coalesce(sqlc.narg(order_id), order_id), resolved_by = sqlc.arg(staff_id), note = sqlc.arg(note)
WHERE id = sqlc.arg(id);
