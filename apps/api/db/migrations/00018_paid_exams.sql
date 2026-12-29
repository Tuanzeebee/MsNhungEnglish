-- +goose Up
-- Exams for sale (VietQR + SePay). price_vnd = 0 means free; unpublishing a paid exam stops selling it.
ALTER TABLE exams
    ADD COLUMN price_vnd  bigint NOT NULL DEFAULT 0 CHECK (price_vnd = 0 OR price_vnd BETWEEN 10000 AND 100000000),
    ADD COLUMN sale_blurb text   NOT NULL DEFAULT '',
    ADD COLUMN pdf_url    text;

CREATE TABLE bundles (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title      text        NOT NULL,
    blurb      text        NOT NULL DEFAULT '',
    price_vnd  bigint      NOT NULL CHECK (price_vnd BETWEEN 10000 AND 100000000),
    active     boolean     NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE bundle_exams (
    bundle_id bigint NOT NULL REFERENCES bundles (id) ON DELETE CASCADE,
    exam_id   bigint NOT NULL REFERENCES exams (id),
    PRIMARY KEY (bundle_id, exam_id)
);
CREATE TABLE coupons (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code       text        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),
    percent    integer     CHECK (percent BETWEEN 1 AND 100),
    amount_vnd bigint      CHECK (amount_vnd > 0),
    expires_at timestamptz,
    max_uses   integer     CHECK (max_uses > 0),
    active     boolean     NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (num_nonnulls(percent, amount_vnd) = 1)
);

-- Money records: never deleted from the website.
CREATE TABLE exam_orders (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code         text        NOT NULL UNIQUE,
    user_id      bigint      NOT NULL REFERENCES users (id),
    subtotal_vnd bigint      NOT NULL CHECK (subtotal_vnd >= 0),
    discount_vnd bigint      NOT NULL DEFAULT 0 CHECK (discount_vnd >= 0),
    total_vnd    bigint      NOT NULL CHECK (total_vnd >= 0),
    coupon_id    bigint      REFERENCES coupons (id),
    status       text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'refunded')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    paid_at      timestamptz,
    refunded_at  timestamptz,
    confirmed_by bigint      REFERENCES users (id), -- staff who opened or refunded it by hand
    note         text        NOT NULL DEFAULT '',
    CHECK (total_vnd = subtotal_vnd - discount_vnd)
);
CREATE INDEX exam_orders_user_idx ON exam_orders (user_id, created_at DESC);
CREATE INDEX exam_orders_coupon_idx ON exam_orders (coupon_id) WHERE coupon_id IS NOT NULL;
CREATE TABLE exam_order_lines (
    order_id  bigint  NOT NULL REFERENCES exam_orders (id),
    position  integer NOT NULL,
    exam_id   bigint  REFERENCES exams (id),
    bundle_id bigint  REFERENCES bundles (id),
    title     text    NOT NULL,
    price_vnd bigint  NOT NULL,
    PRIMARY KEY (order_id, position),
    CHECK (num_nonnulls(exam_id, bundle_id) = 1)
);
-- What the order opens. A user owns an exam when a paid order of theirs has a row here.
CREATE TABLE exam_order_exams (
    order_id bigint NOT NULL REFERENCES exam_orders (id),
    exam_id  bigint NOT NULL REFERENCES exams (id),
    PRIMARY KEY (order_id, exam_id)
);
CREATE INDEX exam_order_exams_exam_idx ON exam_order_exams (exam_id);

CREATE TABLE bank_transactions (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sepay_id       bigint      NOT NULL UNIQUE,
    amount_vnd     bigint      NOT NULL,
    content        text        NOT NULL,
    account        text        NOT NULL,
    reference      text        NOT NULL DEFAULT '',
    bank_time      text        NOT NULL DEFAULT '',
    order_id       bigint      REFERENCES exam_orders (id),
    status         text        NOT NULL CHECK (status IN ('matched', 'review', 'resolved')),
    reason         text        NOT NULL DEFAULT '',
    resolved_by    bigint      REFERENCES users (id),
    note           text        NOT NULL DEFAULT '',
    received_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bank_transactions_review_idx ON bank_transactions (received_at DESC) WHERE status = 'review';

-- +goose Down
DROP TABLE bank_transactions;
DROP TABLE exam_order_exams;
DROP TABLE exam_order_lines;
DROP TABLE exam_orders;
DROP TABLE coupons;
DROP TABLE bundle_exams;
DROP TABLE bundles;
ALTER TABLE exams DROP COLUMN pdf_url, DROP COLUMN sale_blurb, DROP COLUMN price_vnd;
