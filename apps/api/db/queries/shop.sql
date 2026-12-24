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
