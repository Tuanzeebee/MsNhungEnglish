---
name: api-endpoint
description: Use when adding or changing an HTTP endpoint in apps/api (new route, new field in a response, new query). Walks the full path from migration to generated TS client so web and mobile stay in sync.
---

# Add or change an API endpoint

Work through the steps in order. Skip a step only if it truly doesn't apply, such as when no schema change is needed.

1. **Schema:** if new columns or tables are needed, follow the `db-migration` skill (new goose file with Up and Down), then run `make migrate`.
2. **Query:** add SQL to `apps/api/db/queries/<domain>.sql` with a sqlc annotation:
   ```sql
   -- name: ListExamsBySkill :many
   SELECT * FROM exams WHERE skill = $1 AND published ORDER BY created_at DESC;
   ```
3. **Generate:** run `make sqlc`. This writes `internal/store/*.go` (never edit those by hand).
4. **Service:** add a method in `internal/<domain>/service.go`. Put business rules here, return domain errors (`ErrNotFound`, `ErrForbidden`…), and use `pgx.BeginFunc` + `store.New(tx)` for multi-statement writes.
5. **Handler:** add a method in `internal/<domain>/handler.go`. Decode with `httpx.Decode`, validate (`httpx.ValidationError` with a field→message map in Vietnamese), call the service, then answer with `httpx.JSON` / `httpx.Error`. Map domain errors to the statuses in `apps/api/CLAUDE.md`.
6. **Route:** mount it in `internal/app/app.go` (`App.Router`) under `/v1`. Wrap it with `auth.Require("teacher","admin")` when only staff may call it.
7. **Test:** add a table-driven unit test for the pure logic and an integration case in `internal/app/app_test.go` (real Postgres) for the HTTP flow, including auth failures (401/403).
8. **Contract:** document the path, parameters, request/response schemas and error responses in `docs/openapi.yaml`. Reuse `components/schemas` and `components/responses`.
9. **Client:** run `make api-client` and fix any TypeScript errors in apps/web and apps/mobile (`pnpm --filter web typecheck`).
10. **Verify:** run `cd apps/api && go test ./...` (`openapi_test.go` fails if steps 6 and 8 disagree), then `make lint`.

Checklist before committing: no answers or explanations leak through public exam routes, ownership is checked for per-user resources, and the error messages shown to users are in Vietnamese.
