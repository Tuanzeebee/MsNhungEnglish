# apps/api — Go backend

## Layout
```
cmd/api/main.go        One binary: `serve` (default) · `migrate up|down|status|reset` · `seed` · `import-exam`
db/migrations/*.sql    goose migrations (embedded via db/embed.go)
db/queries/*.sql       SQL for sqlc (one file per domain)
db/seed/sample.json    Sample data (dữ liệu mẫu) generated from legacy-html by db/seed/gen-from-legacy.mjs
sqlc.yaml              sqlc config → internal/store (generated, do not edit)
internal/config        Env parsing with dev defaults
internal/httpx         JSON helpers, error envelope, request-id/logging/recover middleware
internal/app           Wiring: builds services, the chi router, route ↔ OpenAPI test, integration tests
internal/auth          argon2id hashing, JWT access tokens, rotating refresh tokens, middleware, /v1/auth/*
internal/auth/principal  The caller in the request context (principal.From(ctx)), importable by every domain
internal/user          User lookups and creation
internal/exam          Exam CRUD, public (answer-free) views, text import parser
internal/attempt       Start/submit attempts, server-side grading, history
internal/vocab         Vocabulary sets, known words
internal/lead          Placement-test lead form (+ email notification)
internal/storage       S3 presigned uploads (SeaweedFS in dev, S3/R2 in prod)
```
Larger domains (`auth`, `exam`, `attempt`) split `service.go` (business logic over `*store.Queries`, which is the repository layer) from `handler.go` (decode → validate → call service → encode). Small ones (`user`, `vocab`, `lead`, `storage`) keep both in one file until they grow. `App.Router()` in `internal/app/app.go` mounts every route.

## Adding an endpoint
Follow the `api-endpoint` skill. In short: migration → query in `db/queries` → `make sqlc` → service method → handler → route in `internal/app/app.go` → test → `docs/openapi.yaml` → `make api-client` → `go test ./...`.

## Migrations and queries
- Use `db-migration` skill. Create files with `goose -dir db/migrations create <name> sql` (or copy the numbering by hand: `00002_add_x.sql`). Each file needs both `-- +goose Up` and `-- +goose Down`. Never edit a committed migration; add a new one.
- Queries use sqlc annotations (`-- name: GetExam :one`). Nullable columns become pointers (`emit_pointers_for_null_types`). `timestamptz` maps to `time.Time`.
- Multi-statement writes go through `store.New(tx)` inside `pgx.BeginFunc`.
- Seed (`make seed` → `api seed`) is idempotent: it upserts the teacher from `SEED_TEACHER_*` (fails without a password), upserts sample students with the same password (never in production), and adds sample exams/vocab sets only if missing (`is_sample = true`).

## Errors and HTTP status
Every error body is `{"error":{"code":"<snake_case>","message":"<Vietnamese, user-facing>","details":{...}}}`: use `httpx.Error`, `httpx.ValidationError` (422 + details) and `httpx.Internal` (logs, returns a generic 500). Decode bodies with `httpx.Decode` (1 MiB cap, unknown fields → 400) and path ids with `httpx.IDParam`.
| Status | code | When |
|---|---|---|
| 400 | `bad_request` | malformed JSON or path param |
| 401 | `unauthenticated` | no or expired access token, bad credentials |
| 403 | `forbidden` | wrong role or not the owner |
| 404 | `not_found` | missing resource (also for resources the user may not see) |
| 409 | `conflict` | duplicate email, attempt already submitted |
| 422 | `validation_failed` | semantic validation; `details` maps field → message |
| 409 | `exam_changed` | submit references questions that no longer exist (exam edited mid-attempt) |
| 422 | `time_expired` | submit after deadline + grace period |
| 429 | `too_many_requests` | per-IP rate limit on login/register/leads (`clientIP` in `internal/app`), per account on login, per user on class codes |
| 500 | `internal` | anything else; the real error is only logged |
Services return sentinel errors (`exam.ErrNotFound`, …); handlers map them to statuses. Never leak SQL errors to clients.

## Auth
- `Issuer.Authenticate` (global middleware) reads `Authorization: Bearer` first, then the `access_token` cookie, and never rejects. `auth.Require()` (any signed-in user) / `auth.Require("teacher","admin")` guard routes. `principal.From(ctx)` returns the caller (UserID 0 = anonymous).
- Web clients get httpOnly cookies. Clients that send `X-Client: mobile` get tokens in the JSON body instead.

## Tests
- Unit tests next to the code (table-driven): `exam/parse_test.go`, `attempt/grade_test.go`, `auth/auth_test.go`.
- Integration tests in `internal/app` hit a real Postgres at `TEST_DATABASE_URL` (the `msnhung_test` database created by `infra/docker/postgres/init.sql`). They skip when it is unset.
- `internal/app/openapi_test.go` fails when a chi route is missing from `docs/openapi.yaml` or the other way round.
- Run: `go test ./...` · one test: `go test ./internal/attempt -run TestGrade -v`.
