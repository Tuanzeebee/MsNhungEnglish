# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product

Ms.Nhung English is the website and app for an English center in Vietnam.

- **Phase 1 (live scope):** the teacher (cô Nhung) publishes multiple-choice exams. Students take them with a timer, the server grades them, and students review explanations. There is also flashcard vocabulary by topic and a placement-test lead form.
- **Phase 2 (placeholder only):** paid online courses, VNPay/MoMo payments, video lessons. The `courses`/`orders` tables exist but stay empty. Don't build Phase 2 features unless asked.
- The site will be registered with Bộ Công Thương. The footer must show owner info and the tax code (MST), and link to the privacy, terms and payment/refund policy pages. Use the `bct-compliance` skill when touching those.

## Stack and layout

```
apps/api            Go · chi · pgx/v5 · sqlc · goose (embedded) · slog      → apps/api/CLAUDE.md
apps/web            Next.js App Router · TypeScript · Tailwind v4 · pnpm    → apps/web/CLAUDE.md
apps/mobile         Expo · Expo Router · NativeWind                          → apps/mobile/CLAUDE.md
packages/api-client TS types generated from docs/openapi.yaml + openapi-fetch client
packages/tokens     Design tokens (colors, font, container) shared by web + mobile
docs/               openapi.yaml (API contract) · architecture.md · decisions/ (ADRs) · progress.md
infra/docker        Dockerfiles + postgres init
legacy-html/        Approved HTML design. Read-only source of truth for UI
```

Infra: PostgreSQL, S3-compatible storage (SeaweedFS in dev because MinIO images are gone, see ADR 0002; S3/R2 in prod), Mailpit (dev SMTP), Docker Compose, GitHub Actions.

## Commands (run from repo root; `make help` lists all)

| Command                                                      | What it does                                                                              |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `make dev`                                                   | Create `.env` if missing, start postgres/s3/mailpit/api/web, run migrations               |
| `make down` / `make logs s=api` / `make ps`                  | Stop, tail logs, and show status of the stack                                             |
| `make migrate` / `make migrate-down` / `make migrate-status` | goose migrations, run inside the `api` container                                          |
| `make seed`                                                  | Load sample exams/vocab and the teacher account (needs `SEED_TEACHER_PASSWORD` in `.env`) |
| `make sqlc`                                                  | Regenerate `apps/api/internal/store` from `db/queries/*.sql`                              |
| `make api-client`                                            | Regenerate `packages/api-client/src/schema.d.ts` from `docs/openapi.yaml`                 |
| `make test`                                                  | Go tests + web typecheck + hook tests                                                     |
| `make lint` / `make fmt`                                     | golangci-lint + eslint / gofmt + prettier                                                 |
| `make hooks-test`                                            | Test `.claude/hooks/*.mjs`                                                                |
| `make build`                                                 | Build production Docker images                                                            |

Single Go test: `cd apps/api && go test ./internal/exam -run TestParseImport -v`. Integration tests need `TEST_DATABASE_URL` and the dev postgres up; without it they skip.

## Conventions

- Code, identifiers and comments are in **English**. User-facing text, docs and guides are in **Vietnamese**.
- The API contract comes first. Any route change must also update `docs/openapi.yaml` and run `make api-client`. A Go test (`internal/app`) fails if the router and the spec differ.
- The server is authoritative. Grading, timing and roles are enforced in Go, never only in the client. `GET /v1/exams/{id}` never returns answers or explanations.
- Use only the Bộ Công Thương / center info config files: `apps/web/lib/site.ts` (web) and `packages/tokens` (colors). Don't hard-code hotline, tax code or hex colors in components.
- Mark seed and sample data clearly as sample data (`[Dữ liệu mẫu]`).

## Design tokens (from legacy-html, defined in packages/tokens)

brand `#0E4D8C` · brand-dark `#0A3B6C` · brand-ink `#001B38` · brand-soft `#F1F8FF` · brand-sky `#E2F1FF` · brand-accent `#F28C28` · tint mint `#E4F6DD` / peach `#FDE8D8` / cream `#FFF6DD` / blue `#D6E8FB` · body text `#575757` · font **Nunito** (latin + vietnamese subsets) · container `max-w-site` = 1140px.

## Working rules

1. Work in phases and checkpoints. Finish a unit of work, summarise it, list key files and the commands to verify, then wait for the user. Track phases in `docs/progress.md`.
2. Ask before installing anything on the machine (Go, Node, Docker, CLIs, browsers). Project dependencies via `pnpm add` / `go get` are fine.
3. Commit locally, one commit per unit of work, using Conventional Commits (`feat(api): …`, `fix(web): …`).

## Never

- Modify anything in `legacy-html/` (a hook blocks it).
- Read or write `.env`, `*.pem`, `*.key` or `secrets/`. Put new variables in `.env.example` with dev-only values.
- Run `git push`, add remotes, use `--force`, or run `DROP DATABASE` / `migrate reset` (hooks block these). Ask the user instead.
- Invent student results, reviews, testimonials, teacher credentials or statistics. Leave `[...]` placeholders.

## Claude Code setup in this repo

- Hooks (`.claude/hooks`, Node `.mjs`, cross-platform): `guard-files` and `guard-bash` (PreToolUse blockers), `format` (gofmt/goimports/prettier after edits, never blocks), `session-context` (repo state at session start).
- Skills (`.claude/skills`): `api-endpoint`, `db-migration`, `exam-content`, `ui-page`, `bct-compliance`, `dev-env` (manual: `/dev-env`).
- Subagents (`.claude/agents`): `code-reviewer` (read-only review), `test-writer`.
