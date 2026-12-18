# Đổi Gemini sang OpenAI + ocr-worker lên production — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Worker đọc sách ETS bằng OpenAI Responses API thay cho Gemini, mọi tên `gemini*` trong DB/API/web/worker
đổi thành `ai*`, và `docker-compose.prod.yml` có service `ocr-worker`.

**Architecture:** Chỉ `worker/llm.py` nói chuyện với nhà cung cấp. Các reader (`bookmap.py`, `reader.py`, `gemini.py`)
giữ nguyên prompt và schema; `llm.py` tự chuyển schema sang dạng `strict` của OpenAI và chuyển `{"text": …}` sang
`input_text`. Audio vẫn do faster-whisper chạy CPU trong container, không đổi. Cache S3 giữ nguyên (khoá có tên model
nên tự tách khỏi cache Gemini cũ).

**Tech Stack:** Python 3.12 + httpx (worker), Go chi + goose + sqlc (API), Next.js (web), Docker Compose.

**Spec:** không có spec riêng; các quyết định nằm ở mục "Quyết định" dưới đây (đã chốt với người dùng 18/12/2026).
Đọc kèm `docs/ocr-worker.md` và `docs/superpowers/specs/2026-12-16-gemini-import-design.md` (luồng đọc sách hiện tại).

## Quyết định (đã chốt)

1. Bỏ hẳn Gemini, không giữ hai nhà cung cấp song song.
2. Đổi **hết** tên sang `ai*`: cột `auto_gemini` → `auto_ai`, `gemini_action` → `ai_action`; trạng thái
   `gemini_queued`/`gemini_running` → `ai_queued`/`ai_running`; route `POST /v1/import-drafts/{id}/gemini` →
   `/v1/import-drafts/{id}/ai`; JSON `gemini_enabled` → `ai_enabled`, `auto_gemini` → `auto_ai`.
3. Chạy thử (Task 0) **trước** khi sửa code; khung cắt kém thì dừng, hỏi người dùng.
4. Server prod 2 vCPU / 4 GB: worker giới hạn **1 CPU, 2 GB RAM**.
5. Model mặc định chọn sau Task 0 giữa `gpt-5.6-luna` và `gpt-5.4-mini`; tới lúc đó code để `gpt-5.4-mini`.

## Global Constraints

- Claude không đọc/ghi `.env`. Người dùng tự thêm `OPENAI_API_KEY=` (và `OPENAI_MODEL` nếu muốn) vào `.env`.
- Biến mới: `OPENAI_API_KEY`, `OPENAI_MODEL` (mặc định `gpt-5.4-mini`), `OPENAI_CONCURRENCY` (mặc định `4`),
  `OPENAI_MIN_INTERVAL` (giây, mặc định `0.5`), `OPENAI_REASONING` (mặc định `low`). Xoá mọi `GEMINI_*`.
- Mọi lời gọi tốn tiền thật (Task 0, Task 4) cần người dùng đồng ý ngay trước khi chạy, kèm số tiền ước tính.
- Chữ hiện cho cô giáo: "AI" thay cho "Gemini" (ví dụ "AI kiểm tra", "AI đang đọc đề"). Không nhắc tên OpenAI trên web.
- Mỗi task một commit Conventional Commits, kết thúc bằng dòng `Co-Authored-By` của phiên.
- Route đổi ⇒ sửa `docs/openapi.yaml` + `make api-client` (test `internal/app` so router với spec).
- Không sửa migration đã commit (`00008_imports.sql`); thêm `00009`.
- Ghi `docker-compose.prod.yml` đã được người dùng cho phép (18/12/2026), chỉ để thêm `ocr-worker`.

## Review Focus

1. **Tài khoản OpenAI hết tiền** (429 `insufficient_quota`): việc phải quay về hàng đợi với thông báo rõ, không
   thất bại vĩnh viễn và không gọi lại liên tục → test `test_insufficient_quota_defers_an_hour` (Task 1).
2. **Model từ chối hoặc trả lời dở** (`refusal`, `status: "incomplete"`): phải ra `ValueError` để reply không bị
   cache → test `test_refusal_and_incomplete_raise_value_error` (Task 1).
3. **Field không bắt buộc trả về `null`** (strict schema bắt mọi field có mặt): reader phải coi `null` như thiếu
   → test `test_read_questions_accepts_null_box_and_text` (Task 1).
4. **Bản nháp đang `gemini_queued` lúc deploy migration**: phải thành `ai_queued` và worker mới vẫn nhận
   → test `TestMigrationRenamesGeminiStatuses` (Task 2) + `test_claims_ai_queued_job` (Task 2).
5. **Prod thiếu biến môi trường của worker**: compose phải báo lỗi ngay lúc `up`, không chạy âm thầm
   → `docker compose -f docker-compose.prod.yml config` với env thiếu phải lỗi (Task 3).

---

### Task 0: Chạy thử OpenAI trên trang thật (không sửa repo)

**Files:**

- Create (ngoài repo): `<scratchpad>/probe_openai.py`

**Interfaces:**

- Consumes: `worker.reader.QUESTIONS_PROMPT`, `QUESTIONS_SCHEMA`, `KEY_SCHEMA`, `box_px`; `worker.pages.render_pages`.
- Produces: quyết định đi tiếp/dừng + model mặc định (ghi vào Task 4 và báo người dùng).

- [ ] **Step 1:** Hỏi người dùng đường dẫn thư mục sách ETS trên máy và nhờ họ thêm `OPENAI_API_KEY` vào `.env`.
- [ ] **Step 2:** Viết script: render 5 trang của Test 3 bằng `render_pages` (1 trang Part 1 có ảnh, 1 trang Part 3–4
      có hình/bảng, 1 trang Part 5, 1 trang Part 7 có đoạn văn, 1 trang bảng đáp án), gửi lên
      `https://api.openai.com/v1/responses` với prompt và schema hiện có (schema đã qua `strict()` như Task 1),
      vẽ mọi `box_2d` lên ảnh trang và lưu PNG, in token `usage` từng lời gọi.
- [ ] **Step 3:** Xin người dùng đồng ý chạy (≈ 10 lời gọi, dưới $0,5), rồi chạy trong container:
      `MSYS_NO_PATHCONV=1 docker compose run --rm --no-deps -v "<sách>:/book:ro" -v "<scratchpad>:/probe" ocr-worker python /probe/probe_openai.py /book <model>`
      cho `gpt-5.6-luna` và `gpt-5.4-mini`.
- [ ] **Step 4:** Xem PNG. Đạt khi: khung bao trọn câu/ảnh/đoạn văn (lệch không quá ~2% trang), số câu đọc đúng,
      chữ đáp án bảng khớp. Báo người dùng kết quả + chi phí thật từng model. **Kém ⇒ dừng, hỏi người dùng.**
      Không commit.

### Task 1: `llm.py` gọi OpenAI Responses API

**Files:**

- Modify: `apps/ocr-worker/worker/llm.py` (viết lại phần gửi request; giữ cache, pacing, trần lượt)
- Modify: `apps/ocr-worker/worker/pipeline.py:98` (`GEMINI_CONCURRENCY` → `OPENAI_CONCURRENCY`, mặc định 4)
- Modify: `apps/ocr-worker/worker/main.py` (`quota_message`, kiểm tra `OPENAI_API_KEY`), `worker/bookmap.py`
  (`"nullable": True` → bỏ, vì `strict()` tự cho phép null)
- Modify: `apps/ocr-worker/pyproject.toml` (mô tả + comment httpx), `.env.example` (khối `GEMINI_*` → `OPENAI_*`)
- Test: `apps/ocr-worker/tests/test_llm.py` (viết lại), `tests/test_reader.py`, `tests/test_bookmap.py`

**Interfaces:**

- Produces (giữ nguyên tên cho người gọi): `Client.call(kind, parts, schema, version=1, check=None) -> dict`,
  `image_part(jpeg: bytes) -> dict`, `QuotaExhausted(retry_at)`, `CallCapReached`, `default()`.
- Produces (đổi): `GeminiBusy` → `Busy(QuotaExhausted)`; thêm `strict(schema: dict) -> dict`; xoá `next_quota_day`,
  `QUOTA_DAY`, `_quota`.
- `image_part` trả `{"type": "input_image", "image_url": "data:image/jpeg;base64,<b64>", "detail": "high"}`.
- `_post` gửi `{"model", "input": [{"role": "user", "content": [...]}], "text": {"format": {"type": "json_schema",
"name": kind, "schema": strict(schema), "strict": true}}, "reasoning": {"effort": OPENAI_REASONING}}`, header
  `Authorization: Bearer $OPENAI_API_KEY`; phần `{"text": t}` đổi thành `{"type": "input_text", "text": t}`.
- Reply: nối `output[*].content[*].text` có `type == "output_text"` rồi `json.loads`.

- [ ] **Step 1: test (RED)** trong `tests/test_llm.py` (HTTP giả bằng `httpx.MockTransport`, như hiện tại):
  - `test_request_shape`: URL `https://api.openai.com/v1/responses`; header `Authorization == "Bearer k"`; body có
    `text.format.strict is True`, `text.format.name == "questions"`, content[0] == `{"type": "input_text", ...}`,
    content[1]["type"] == `"input_image"`.
  - `test_strict_schema`: `strict({"type":"object","properties":{"a":{"type":"integer"},"b":{"type":"string"}},"required":["a"]})`
    == `{"type":"object","properties":{"a":{"type":"integer"},"b":{"type":["string","null"]}},"required":["a","b"],"additionalProperties":False}`;
    đệ quy vào `items` của array; `enum` của field không bắt buộc có thêm `None`.
  - `test_reads_output_text`: reply `{"output":[{"type":"reasoning"},{"type":"message","content":[{"type":"output_text","text":"{\"x\":1}"}]}]}` → `{"x": 1}`.
  - `test_refusal_and_incomplete_raise_value_error`: content `{"type":"refusal"}` → `ValueError`;
    `{"status":"incomplete", ...}` → `ValueError`; reply đó không vào `cache_put`.
  - `test_rate_limit_waits_retry_after`: 429 header `retry-after: 7` rồi 200 → `sleep` nhận 7.
  - `test_rate_limit_gives_up_after_five_waits`: 6 lần 429 → `QuotaExhausted`, `retry_at == now + 15 phút`.
  - `test_insufficient_quota_defers_an_hour`: 429 body `{"error":{"code":"insufficient_quota"}}` → `QuotaExhausted`
    với `retry_at == now + 1 giờ`, không `sleep`.
  - `test_overloaded_model_defers_instead_of_failing`: 503 ×4 → `Busy`, `retry_at == now + 15 phút`.
  - Giữ (đổi tên header/URL nếu cần): `test_timeout_is_retried`, `test_server_errors_give_up_after_three_waits`,
    `test_bad_json_raises_value_error`, `test_cache_hit_skips_http_and_cap`,
    `test_cache_put_and_key_depends_on_kind_and_version`, `test_cap_counts_across_threads`,
    `test_pacing_spaces_call_starts`, `test_a_reply_that_fails_its_check_is_not_cached`,
    `test_a_cached_reply_that_fails_its_check_is_asked_again`. Xoá `test_daily_quota_*`, `test_long_retry_delay_*`.
  - `tests/test_reader.py::test_read_questions_accepts_null_box_and_text`: câu có `"box_2d": None`, block có
    `"text": None` → `PageQuestion.box is None`, `Block.text == ""`, không lỗi.
- [ ] **Step 2:** `make test-worker` → các test mới FAIL.
- [ ] **Step 3:** Viết lại `llm.py` theo Interfaces; `quota_message` trong `main.py`: `Busy` → "AI đang quá tải; …",
      `insufficient_quota` → "Tài khoản AI hết tiền, nhờ kỹ thuật nạp thêm; …", còn lại → "AI đang bị giới hạn lượt; …".
      Phân biệt bằng thuộc tính `reason` (`"busy" | "billing" | "rate"`) trên `QuotaExhausted`.
- [ ] **Step 4:** `make test-worker` → PASS.
- [ ] **Step 5:** `make test`, commit `feat(worker): read ETS books with OpenAI instead of Gemini`.

### Task 2: Đổi tên `gemini*` → `ai*` khắp DB / API / web / worker

**Files:**

- Create: `apps/api/db/migrations/00009_rename_gemini_to_ai.sql`
- Modify: `apps/api/db/queries/imports.sql` (`QueueGemini` → `QueueAI`, cột/trạng thái mới) → `make sqlc`
- Modify: `apps/api/internal/config/config.go` (`GeminiEnabled` → `AIEnabled`, từ `OPENAI_API_KEY`),
  `internal/importer/{service,handler}.go` (`ErrGemini` → `ErrAI`, `Handler.Gemini` → `Handler.AI`, JSON tags),
  `internal/app/app.go:133` (route `/import-drafts/{id}/ai`), `internal/app/{app_test,import_test}.go`
- Modify: `docs/openapi.yaml` (path, `operationId: aiImportDraft`, `ai_enabled`, `auto_ai`, enum trạng thái,
  mô tả 409 nói `OPENAI_API_KEY`) → `make api-client`
- Modify: `apps/web/app/quan-tri/nhap-de/{status.ts,ImportUpload.tsx}`, `ban-nhap/[id]/DraftReview.tsx`
- Modify: `apps/ocr-worker/worker/{db.py,main.py}`; rename `worker/gemini.py` → `worker/assist.py`,
  `tests/test_gemini.py` → `tests/test_assist.py`; chữ "Gemini" trong note/thông báo → "AI"
  (`bookmap.py`, `pipeline.py`, `assist.py`, `main.py`); docstring/comment nhắc Gemini → "the model"
- Test: `apps/api/internal/app/import_test.go`, `apps/ocr-worker/tests/test_db.py`

**Interfaces:**

- Consumes: Task 1 (`llm.Busy`, `QuotaExhausted.reason`).
- Produces: cột `import_books.auto_ai`, `import_drafts.ai_action`; trạng thái `ai_queued`/`ai_running`;
  `POST /v1/import-drafts/{id}/ai` body `{"action": "fix"|"translate"}`; JSON `ai_enabled`, `auto_ai`;
  worker `main.process_ai(conn, job)`, `assist.run_fix(...)`, `assist.run_translate(...)` (chữ ký như cũ).

- [ ] **Step 1: test (RED)**
  - `import_test.go`: đổi `TestImportNeedsGemini` → `TestImportNeedsAI` (409 và body chứa `OPENAI_API_KEY`,
    `ai_enabled == false`, `POST /v1/import-drafts/{id}/ai` → 409); `withGemini` → `withAI`; mọi
    `gemini_queued` → `ai_queued`.
  - `TestMigrationRenamesGeminiStatuses` (Go, cần `TEST_DATABASE_URL`): migrate tới 00008, chèn draft
    `status='gemini_queued', gemini_action='fix'`, migrate lên 00009 → `status='ai_queued', ai_action='fix'`;
    migrate down 1 → trở lại giá trị cũ.
  - `test_db.py::test_claims_ai_queued_job`: draft `ai_queued` → `claim` trả nó với `status == 'ai_running'`;
    `defer` một job `ai_running` → `ai_queued`.
- [ ] **Step 2:** `cd apps/api && go test ./internal/app/...` và `make test-worker` → FAIL.
- [ ] **Step 3:** Migration `00009`: Up — bỏ 2 CHECK cũ (`import_drafts_status_check`,
      `import_drafts_gemini_action_check`; kiểm tên thật bằng `\d import_drafts` trước), `UPDATE` trạng thái,
      `RENAME COLUMN` cả 2 cột, thêm CHECK mới với `ai_queued`/`ai_running`/`ai_action`. Down làm ngược đúng
      từng bước. Theo `.claude/skills/db-migration/SKILL.md`.
- [ ] **Step 4:** `make migrate && make migrate-down && make migrate` đều OK; `make sqlc`; sửa Go, openapi,
      `make api-client`, web, worker cho tới khi build xanh.
- [ ] **Step 5:** `make test` + `pnpm --filter web lint` → PASS; `grep -rni gemini apps docs/openapi.yaml .env.example`
      chỉ còn trong migration 00008/00009 và ghi chú lịch sử.
- [ ] **Step 6:** Mở `make dev`, trang `/quan-tri/nhap-de`: không có khóa → khung báo "Chưa cấu hình AI
      (OPENAI_API_KEY)…", nút Tải lên bị khoá; có khóa → nút mở, ô "Tự nhờ AI sửa các chỗ nghi ngờ" hiện.
- [ ] **Step 7:** Commit `refactor: rename gemini to ai across import DB, API, web and worker`.

### Task 3: `ocr-worker` trong production + CI + tài liệu

**Files:**

- Modify: `docker-compose.prod.yml` (thêm service `ocr-worker`)
- Modify: `.github/workflows/ci.yml` (job "Docker images" build thêm `infra/docker/ocr-worker.Dockerfile`, `push: false`)
- Modify: `infra/docker/ocr-worker.Dockerfile:1` (comment), `docker-compose.yml:80` (comment)
- Modify: `docs/ocr-worker.md` (OpenAI, biến mới, giá ước tính, bỏ đoạn gói miễn phí), `docs/architecture.md`
  nếu nhắc Gemini
- Create: `docs/decisions/0003-openai-for-book-import.md` (vì sao đổi: hạn mức gói miễn phí, đã có khóa OpenAI;
  rủi ro khung cắt và kết quả Task 0)
- Modify: `docs/progress.md` (mục mới "Đổi sang OpenAI" với O1–O4; G7 ghi "thay bằng O4")

**Interfaces:**

- Consumes: biến từ Global Constraints; image `msnhung-ocr-worker:local` (`make build-worker` đã có).

- [ ] **Step 1:** Thêm service, theo mẫu `api` trong cùng file:
  ```yaml
  ocr-worker:
    image: msnhung-ocr-worker:local
    restart: unless-stopped
    environment:
      DATABASE_URL: (như api)
      S3_ENDPOINT / S3_ACCESS_KEY / S3_SECRET_KEY / S3_BUCKET / S3_PUBLIC_URL: (như api), S3_USE_SSL: 'true'
      OPENAI_API_KEY: ${OPENAI_API_KEY:?set OPENAI_API_KEY}
      OPENAI_MODEL: ${OPENAI_MODEL:-<model chọn ở Task 0>}
      PYTHONUNBUFFERED: '1'
    deploy:
      resources:
        limits: { cpus: '1', memory: 2g }
    depends_on:
      postgres: { condition: service_healthy }
      api: { condition: service_healthy }   # migrate vẫn chạy tay mỗi lần deploy (comment đầu file), trước `up`
  ```
  API prod cũng cần `OPENAI_API_KEY` (để bật `ai_enabled`): thêm `OPENAI_API_KEY: ${OPENAI_API_KEY:-}` vào `api`.
  Cập nhật comment đầu file: deploy chạy `make build` (gồm worker).
- [ ] **Step 2: kiểm tra** — `docker compose -f docker-compose.prod.yml config` với đủ biến giả → OK; bỏ
      `OPENAI_API_KEY` → lỗi "set OPENAI_API_KEY". `make build-worker` → OK.
- [ ] **Step 3:** CI build image worker; tài liệu + ADR + progress.
- [ ] **Step 4:** `make test`; commit `feat(infra): run the import worker in production; docs for OpenAI`.

### Task 4: Đo thật + review toàn nhánh

- [ ] **Step 1:** Review toàn nhánh từ commit trước Task 1 bằng subagent `code-reviewer`; sửa Critical/Important (TDD).
- [ ] **Step 2:** Xin người dùng đồng ý chi phí (≈ $0,2–0,7 mỗi Test tuỳ model), rồi
      `make worker-accuracy d="<sách>" t="3 6"` với model chọn ở Task 0 (thêm `--cache` để chạy lại không tốn).
      Ngưỡng: ≥95% câu không cờ, ≥98% đáp án khớp. Xem ảnh cắt bằng `--out`.
- [ ] **Step 3:** Ghi số + chi phí thật vào `docs/progress.md` (O4) và ADR 0003; đạt thì đánh dấu A4/G7 xong,
      không đạt thì ghi số và hỏi người dùng. Commit `docs: OpenAI import accuracy figures`.
