-- +goose Up
-- Phase 2 (online courses + VNPay/MoMo). Intentionally empty: no code uses these yet.
CREATE TABLE courses (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug       text        NOT NULL UNIQUE,
    title      text        NOT NULL,
    price_vnd  bigint      NOT NULL CHECK (price_vnd >= 0),
    published  boolean     NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id      bigint      NOT NULL REFERENCES users (id),
    course_id    bigint      NOT NULL REFERENCES courses (id),
    amount_vnd   bigint      NOT NULL CHECK (amount_vnd >= 0),
    status       text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
    provider     text CHECK (provider IN ('vnpay', 'momo')),
    provider_ref text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE orders;
DROP TABLE courses;
