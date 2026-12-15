---
name: db-migration
description: Use when creating or changing database tables, columns, indexes or constraints in apps/api (goose migrations + sqlc). Covers naming, Up/Down rules and regeneration.
---

# Database migration (goose + sqlc)

## Rules

- **Never edit a migration that has been committed.** Add a new one instead.
- Every file has `-- +goose Up` **and** a working `-- +goose Down` that reverses it exactly.
- File name: `db/migrations/NNNNN_snake_case_description.sql`, where `NNNNN` is the next 5-digit number (`00007_add_exam_slug.sql`). Create it with:
  ```bash
  cd apps/api && goose -dir db/migrations -s create add_exam_slug sql
  ```
- Prefer additive changes. Add new columns as nullable or with a `DEFAULT`; tighten them in a later migration after a backfill.
- Use `bigint GENERATED ALWAYS AS IDENTITY` for ids, `timestamptz NOT NULL DEFAULT now()` for timestamps, `text` + `CHECK` instead of enums, and `ON DELETE CASCADE` only for owned child rows.
- Wrap statements that need it in `-- +goose StatementBegin` / `-- +goose StatementEnd` (functions, DO blocks).

## Steps

1. Write the migration.
2. Run `make migrate`, then `make migrate-status`.
3. Test the rollback: `make migrate-down && make migrate`. Both must succeed.
4. Update `db/queries/*.sql` if needed, then run `make sqlc`.
5. Run `cd apps/api && go build ./... && go test ./...`.
6. If seed data depends on the change, update `db/seed/seed.sql` (it must stay idempotent).
