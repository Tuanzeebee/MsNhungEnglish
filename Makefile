# Ms.Nhung English — common commands. Run `make help` to list them.
# Recipes use bash (Git Bash on Windows), so they behave the same from PowerShell or a POSIX shell.
ifeq ($(OS),Windows_NT)
SHELL := C:/Program Files/Git/bin/bash.exe
endif
.SHELLFLAGS := -ec
.DEFAULT_GOAL := help

# Load .env (if present) and export it to every recipe.
-include .env
export

COMPOSE := docker compose
API_DIR := apps/api
API_EXEC := $(COMPOSE) exec -T api

.PHONY: help
help: ## List available commands
	@grep -hE '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

.env:
	cp .env.example .env
	@echo ">> Created .env from .env.example (dev-only values). Set SEED_TEACHER_PASSWORD before 'make seed'."

# ---------- Dev environment ----------
.PHONY: dev down logs ps migrate migrate-down migrate-status seed reset-db
dev: .env ## Start the full dev stack (postgres, s3, mailpit, api, web) and run migrations
	$(COMPOSE) up -d --build --wait
	$(MAKE) migrate
	@echo ""
	@echo "  Web      http://localhost:$${WEB_PORT:-3000}"
	@echo "  API      http://localhost:$${API_PORT:-8080}/healthz"
	@echo "  Mailpit  http://localhost:8025"
	@echo "  S3 (SeaweedFS) http://localhost:9000  · UI http://localhost:9334"

down: ## Stop the dev stack (keeps data)
	$(COMPOSE) down

logs: ## Follow logs (make logs s=api to filter one service)
	$(COMPOSE) logs -f $(s)

ps: ## Show service status
	$(COMPOSE) ps

migrate: ## Apply all pending DB migrations
	$(API_EXEC) go run ./cmd/api migrate up

migrate-down: ## Roll back the latest migration
	$(API_EXEC) go run ./cmd/api migrate down

migrate-status: ## Show migration status
	$(API_EXEC) go run ./cmd/api migrate status

seed: ## Load sample data + teacher and sample student accounts (needs SEED_TEACHER_PASSWORD in .env)
	$(API_EXEC) go run ./cmd/api seed

reset-db: ## DROP all data, re-migrate and re-seed (asks for confirmation)
	@read -p "Xóa TOÀN BỘ dữ liệu trong database dev? Gõ 'yes' để tiếp tục: " ans && [ "$$ans" = "yes" ] || (echo "Đã hủy."; exit 1)
	$(API_EXEC) go run ./cmd/api migrate reset
	$(MAKE) migrate seed

# ---------- Code generation ----------
.PHONY: sqlc api-client
sqlc: ## Generate Go code from SQL queries (sqlc)
	cd $(API_DIR) && sqlc generate

api-client: ## Generate the TS API client from docs/openapi.yaml
	pnpm --filter @msnhung/api-client generate

# ---------- Quality ----------
.PHONY: test test-api test-worker worker-accuracy test-web test-mobile lint fmt hooks-test mobile
test: test-api test-worker test-web test-mobile hooks-test ## Run all tests

test-api: ## Go tests (integration tests need the dev postgres: make dev)
	cd $(API_DIR) && go test ./...

test-worker: ## OCR worker tests (queue tests use the msnhung_test schema that test-api migrates)
	$(COMPOSE) run --rm --no-deps ocr-worker pytest -q

worker-accuracy: ## OCR accuracy on a local ETS folder: make worker-accuracy d="D:/path/Đề ETS 2023" [t="3 10"]
	@[ -n "$(d)" ] || (echo 'Usage: make worker-accuracy d="<thư mục sách>" [t="3 10"]'; exit 1)
	MSYS_NO_PATHCONV=1 $(COMPOSE) run --rm --no-deps -v "$(d):/book:ro" ocr-worker python -m scripts.accuracy /book $(t)

test-web: ## Web typecheck + self-checks of pure helpers
	pnpm --filter web typecheck
	node --no-warnings "apps/web/app/quan-tri/nhap-de/ban-nhap/[id]/review.check.ts"
	node --no-warnings "apps/web/app/lam-bai/[id]/runner.check.ts"
	node --no-warnings "apps/web/app/quan-tri/admin.check.ts"
	node --no-warnings "apps/web/lib/ranges.check.ts"
	node --no-warnings "apps/web/app/quan-tri/lop/[id]/kiem-tra/deck.check.ts"
	node --no-warnings "apps/web/lib/schedule.check.ts"
	node --no-warnings "apps/web/lib/cart.check.ts"
	node --no-warnings "apps/web/app/quan-tri/tu-vung/rows.check.ts"

test-mobile: ## Mobile typecheck
	pnpm --filter mobile typecheck

mobile: ## Start the Expo dev server (scan the QR code with Expo Go / a dev build)
	pnpm --filter mobile start

lint: ## Lint Go + web
	cd $(API_DIR) && golangci-lint run ./...
	pnpm --filter web lint

fmt: ## Format Go + TS/JS/CSS/MD
	cd $(API_DIR) && gofmt -w . && (command -v goimports >/dev/null && goimports -w . || true)
	pnpm exec prettier --write .

hooks-test: ## Test the Claude Code hook scripts
	node .claude/hooks/test/run.mjs

# ---------- Build ----------
.PHONY: build build-api build-web build-worker
build: build-api build-web build-worker ## Build production Docker images

build-api:
	docker build -f infra/docker/api.Dockerfile -t ghcr.io/tuanzeebee/msnhung-api:local .

build-web:
	docker build -f infra/docker/web.Dockerfile --build-arg NEXT_PUBLIC_SITE_URL="$${NEXT_PUBLIC_SITE_URL:-http://localhost:3000}" -t ghcr.io/tuanzeebee/msnhung-web:local .

build-worker:
	docker build -f infra/docker/ocr-worker.Dockerfile -t ghcr.io/tuanzeebee/msnhung-ocr-worker:local .

# ---------- Content ----------
.PHONY: import-exam
import-exam: ## Import an exam from the teacher's text format: make import-exam f=de.txt title="..." skill=Grammar level="Cơ bản" minutes=10
	@[ -n "$(f)" ] && [ -n "$(title)" ] || (echo 'Usage: make import-exam f=path/to/de.txt title="Tên đề" [skill=Grammar] [level="Cơ bản"] [minutes=10]'; exit 1)
	cd $(API_DIR) && go run ./cmd/api import-exam -title "$(title)" -skill "$(or $(skill),Grammar)" -level "$(or $(level),Cơ bản)" -minutes "$(or $(minutes),10)" "$(abspath $(f))"
