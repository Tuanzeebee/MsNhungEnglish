# Nhập đề ETS bằng Gemini — Kế hoạch thực hiện

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Worker đọc đề ETS bằng Gemini thay cho Tesseract: lập bản đồ trang mỗi PDF/ảnh (kể cả PDF cả cuốn), đọc từng
trang câu hỏi, lưới đáp án, transcript; ra bản nháp đúng định dạng cũ.

**Architecture:** `worker/llm.py` là cổng duy nhất ra Gemini (giãn cách, song song có giới hạn, thử lại, phân biệt
hết lượt phút/ngày, bộ nhớ đệm, trần số lượt). `bookmap.py` (bản đồ trang + gán Test), `reader.py` (prompt + schema
từng loại trang), `assemble.py` (ghép đề, thuần) thay `parse.py`/`ocr.py`. `pipeline.py` nối chúng; `draft.py` giữ
định dạng bản nháp. Hàng đợi thêm "hoãn tới giờ" cho lúc hết lượt ngày.

**Tech Stack:** Python 3.12 (httpx, pymupdf, opencv, faster-whisper, psycopg 3, boto3), Gemini REST
(`gemini-3.5-flash`), Go (chi, sqlc), Next.js.

**Spec:** [docs/superpowers/specs/2026-12-16-gemini-import-design.md](../specs/2026-12-16-gemini-import-design.md)

## Global Constraints

- Code, tên định danh, comment tiếng Anh; chữ cho người dùng tiếng Việt.
- Đổi route/response → sửa `docs/openapi.yaml`, chạy `make api-client`; `internal/app/openapi_test.go` phải pass.
- Không đọc/ghi `.env`. Biến mới chỉ thêm vào `.env.example`.
- Test chỉ dùng chữ tự viết; không commit trang, ảnh, kết quả đo hay bộ nhớ đệm của ETS.
- Test không gọi Gemini thật (`httpx.MockTransport` / hàm giả). Chỉ Task 7 gọi thật, trần 200 lượt cho cả phiên
  (đã dùng ~14 lượt khi đọc thử).
- Không hex màu trong component. `make test` trước mỗi commit; Conventional Commits + trailer
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Định dạng bản nháp (`{exam, sources, pages}`), cờ, ghi chú, API bản nháp và màn hình duyệt không đổi.

## Review Focus

1. **Hết lượt ngày giữa chừng:** bản nháp phải về `queued` có giờ hẹn, không `failed`; chạy lại không gọi lại trang
   đã đọc (bộ nhớ đệm). Test: Task 1 (`test_daily_quota_raises`), Task 5 (`test_deferred_draft_waits`).
2. **PDF cả cuốn và trang lạc Test:** trang trước trang ngăn đầu tiên, số Test Gemini đọc sai, file trong thư mục Test.
   Test: Task 2 (`test_assign_tests_*`).
3. **Câu đọc được hai nơi / thiếu chữ cái lựa chọn / khung ảnh lệch mép:** ưu tiên file thư mục Test; ô thiếu để
   rỗng + cờ; khung kẹp trong trang. Test: Task 3, Task 4.
4. **Gemini trả JSON hỏng hoặc thiếu trường:** một trang lỗi không làm mất trang khác; trang lỗi → cờ/`failed` có
   thông báo. Test: Task 3 (`test_read_page_rejects_bad_json`).
5. **Nhiều luồng gọi cùng lúc:** heartbeat/DB chỉ từ luồng chính; trần số lượt đếm đúng khi song song. Test: Task 1
   (`test_cap_counts_across_threads`).

---

### Task 1: Cổng gọi Gemini (`worker/llm.py`)

**Files:** Create `apps/ocr-worker/worker/llm.py`, `apps/ocr-worker/tests/test_llm.py`. Modify
`apps/ocr-worker/worker/gemini.py` (dùng `llm.call`, bỏ `call_gemini`/`RETRY_WAITS`), `tests/test_gemini.py`,
`.env.example` (`GEMINI_MODEL=gemini-3.5-flash`, `GEMINI_CONCURRENCY=3`, `GEMINI_MIN_INTERVAL=4`).

**Interfaces — Produces:**

- `class QuotaExhausted(Exception)`: `.retry_at: datetime` (UTC).
- `class CallCapReached(Exception)`.
- `class Client(transport=None, cache_get=None, cache_put=None, max_calls=None, sleep=time.sleep, clock=time.monotonic)`
  - `.call(kind: str, parts: list, schema: dict, version: int = 1) -> dict` — cache key
    `sha256(model|kind|version|json(parts))`; cache hit → no HTTP, không tính vào trần.
  - `.calls: int` (lượt HTTP thật, thread-safe).
- `image_part(jpeg: bytes) -> dict` (`inline_data` base64).
- `def default() -> Client` — client toàn cục của worker (cache S3 do `main` gắn).

Giá trị: model `os.environ.get("GEMINI_MODEL", "gemini-3.5-flash")`; `generationConfig` có
`responseMimeType: application/json`, `responseSchema`, `thinkingConfig: {thinkingLevel: "low"}`; timeout 300 s;
song song tối đa `GEMINI_CONCURRENCY` (Semaphore), lượt bắt đầu cách nhau ≥ `GEMINI_MIN_INTERVAL` giây.
429: đọc `error.details[].retryDelay` ("37s"); quotaId chứa `PerDay` hoặc delay > 600 s → `QuotaExhausted(now+delay,
tối thiểu 1 giờ)`; ngược lại chờ delay (mặc định 30 s) và thử lại, tối đa 5 lần. 5xx / `httpx.TimeoutException` /
`httpx.TransportError` → chờ 2, 8, 30 s rồi thử lại, hết thì ném lỗi.

- [ ] **Step 1: test (RED)** — `test_short_429_waits_retry_delay` (429 `retryDelay:"7s"` rồi 200 → `sleep` nhận 7,
      trả JSON), `test_daily_quota_raises` (429 quotaId `GenerateRequestsPerDayPerProjectPerModel` → `QuotaExhausted`),
      `test_timeout_is_retried` (transport ném `httpx.ReadTimeout` một lần), `test_cache_hit_skips_http_and_cap`
      (cache_get trả dict → transport không được gọi, `calls == 0`), `test_cap_counts_across_threads` (max_calls=3, 6
      luồng → đúng 3 lượt thành công, 3 `CallCapReached`), `test_request_shape` (header `x-goog-api-key`,
      `thinkingLevel == "low"`, model trong URL). `test_gemini.py` đổi sang client giả có `.call`.
- [ ] **Step 2:** chạy `python -m pytest -q tests/test_llm.py` → FAIL (module chưa có).
- [ ] **Step 3:** viết `llm.py`; `gemini.run_fix/run_translate/fix_question/translate_group` nhận `client`
      (mặc định `llm.default()`) và gọi `client.call("fix"|"translate", parts, schema)`.
- [ ] **Step 4:** pytest worker (host) xanh.
- [ ] **Step 5:** `make test`, commit `feat(worker): one Gemini client with pacing, quota handling, cache and call cap`.

### Task 2: Xếp file + bản đồ trang (`classify.py`, `worker/bookmap.py`)

**Files:** Modify `worker/classify.py`, `tests/test_classify.py`, `worker/main.py` (`expand_zip` dùng
`classify.useful`). Create `worker/bookmap.py`, `tests/test_bookmap.py`.

**Interfaces — Produces:**

- `classify.kind_of(name) -> "audio" | "doc" | None` theo đuôi file (`.mp3 .m4a .wav` / `.pdf .jpg .jpeg .png .webp`);
  `classify.useful(name) -> bool`. `classify(files)` như cũ nhưng: audio ngoài thư mục Test → unrecognized; doc ngoài
  thư mục Test → `test_no` 0; dedupe sha256 → 0 như cũ.
- `bookmap.ROLES = ("skip", "divider", "questions", "transcript", "solution", "answer_key")`.
- `bookmap.map_pages(thumbs: list[bytes], client) -> list[dict]` — lô 20 ảnh/lượt (`kind="map"`), trả
  `[{index, role, test_no, tests, rotation}]` theo thứ tự trang; trang Gemini bỏ sót → `role "skip"`.
- `bookmap.assign_tests(pages, folder_test: int) -> list[dict]` — luật spec 2.2; trả bản sao có `test_no` cuối
  (None = bỏ).
- `bookmap.tests_of(files) -> set[int]` — Test có thư mục (audio/doc test_no>0) hoặc có trang questions/transcript/
  solution.

- [ ] **Step 1: test (RED)** — `test_classify_audio_and_docs` (LC.pdf ở gốc → doc test 0; `Test 3/ĐỀ.pdf` → doc 3;
      `Test 3/AUDIO.mp3` → audio 3; `notes.txt` → unrecognized; mp3 ở gốc → unrecognized; NFD), `test_classify_dedupes_shared_key`,
      `test_assign_tests_follows_dividers` (skip, divider 1, questions(Gemini nói 15), questions, divider 2, questions →
      None,1,1,1,2,2), `test_assign_tests_before_first_divider_uses_page_number`, `test_assign_tests_folder_wins`,
      `test_map_pages_batches_and_fills_gaps` (45 ảnh → 3 lượt; lượt 2 thiếu trang 25 → skip; `index` toàn cục),
      `test_tests_of`.
- [ ] **Step 2:** chạy → FAIL.
- [ ] **Step 3:** viết code; prompt bản đồ ghi rõ các role, `test_no` = số Test in trên trang, `tests` cho lưới đáp án,
      `rotation` theo chiều kim đồng hồ.
- [ ] **Step 4:** xanh. **Step 5:** `make test`, commit `feat(worker): sort files by type and map book pages with Gemini`.

### Task 3: Đọc từng loại trang (`worker/reader.py`)

**Files:** Create `worker/reader.py`, `tests/test_reader.py`.

**Interfaces — Produces** (dataclass, thuần trừ gọi `client.call`):

- `Box(page: int, x: int, y: int, w: int, h: int)` (chuyển từ `parse.py`).
- `box_px(box_2d, width, height, page, pad=0.015) -> Box | None` — `[ymin,xmin,ymax,xmax]`/1000 → pixel, chừa lề, kẹp
  trong trang; khung rỗng/ngược → None.
- `PageQuestion(number, prompt, options: list[str], unclear: bool, box: Box | None)` — `options` đặt theo chữ cái
  (A..D; thiếu chữ giữa → ""; chữ trùng → giữ lần đầu).
- `Block(first, last, kind: "picture"|"passage", box: Box | None, text: str)`.
- `read_questions(jpeg, page, size, client) -> (list[PageQuestion], list[Block])` (`kind="questions"`).
- `read_key(jpeg, test_no, client) -> dict[int, str]` (`kind="key"`, tham số `test_no` trong prompt; ô dạng
  `"12 B"`; ô hỏng bỏ qua; số ngoài 1–200 bỏ).
- `read_transcript(jpeg, client) -> (list[tuple[int, int, str]], dict[int, str])` (`kind="transcript"`: segments
  và đáp án đánh dấu) — dùng cho cả trang lời giải.
- Mọi hàm ném `ValueError` khi JSON thiếu trường bắt buộc.

- [ ] **Step 1: test (RED)** — `test_box_px_scales_pads_and_clamps`, `test_box_px_rejects_empty`,
      `test_read_questions_places_options_by_letter` (B,C,D → ["", b, c, d]), `test_read_questions_blocks`,
      `test_read_key_parses_cells` ("1 B", "2 (C)", "x", "300 A" → {1:"B",2:"C"}), `test_read_transcript`,
      `test_read_page_rejects_bad_json`.
- [ ] **Step 2:** FAIL. **Step 3:** viết prompt/schema như bản đọc thử (spec 2.3). **Step 4:** xanh.
- [ ] **Step 5:** `make test`, commit `feat(worker): Gemini readers for question pages, answer grids and transcripts`.

### Task 4: Ghép đề, bỏ OCR (`worker/assemble.py`, `draft.py`)

**Files:** Create `worker/assemble.py`, `tests/test_assemble.py`. Modify `worker/draft.py` (nhận `Group`/`Question`
của `assemble`, `Box` từ `reader`; cờ `unclear` → "Câu N: chữ chưa rõ, cô xem lại với ảnh gốc."; bỏ `CONF_MIN`,
`guessed`), `worker/answers.py` (chỉ còn `merge_answers`), `worker/gemini.py` (`OCR_TEXT_FLAG = "chưa rõ"`),
`worker/crops.py` (chỉ còn `crop`), `worker/pages.py` (bỏ `upright`; `render_pages(data, name, dpi, rotations=None)`),
`tests/test_draft.py`, `tests/test_answers.py` (chỉ test merge), `tests/test_gemini.py`. Delete `worker/parse.py`,
`worker/ocr.py`, `tests/test_parse.py`, `tests/test_ocr.py`.

**Interfaces — Produces:**

- `assemble.part_of(n) -> int` (1–6→1, 7–31→2, 32–70→3, 71–100→4, 101–130→5, 131–146→6, 147–200→7).
- `Question(number, prompt, options, unclear, page_key: str | None, box: Box | None)`;
  `Group(part, first, last, questions: list[Question], passage: str | None, images: list[Image])`;
  `Image(page_key, box: Box, kind)`.
- `assemble.groups(pages: list[PageRead]) -> list[Group]` với `PageRead(page_key, priority, questions, blocks)`:
  ưu tiên `priority` nhỏ (0 = file thư mục Test, 1 = cả cuốn), rồi thứ tự trang; P2 7–31 luôn có câu giữ chỗ; nhóm
  theo spec 2.3; blocks: P1 picture theo số câu, P3/4 picture, P6/7 passage (ảnh + chữ nối `\n\n`).
- `assemble.transcripts(segments, groups) -> dict[int, str]` (key = `group.first`).
- `draft.build_draft(test_no, book_title, groups, answers, transcripts, audio_url, missing, answer_flags, page_keys)`
  — `media` gộp vào `Group.images`; Part 1 không ảnh → `missing_photo`; P3/4 nhắc "graphic" mà không hình →
  `missing_photo`.

- [ ] **Step 1: test (RED)** — `test_part_of`, `test_groups_listening_triples_and_part2_placeholders`,
      `test_groups_prefers_test_folder_pages`, `test_groups_part7_follows_passages`, `test_groups_attach_images`,
      `test_transcripts_by_segment`; `test_draft.py` cập nhật sang `assemble.Group` (cờ `unclear`, option rỗng, câu
      thiếu, ảnh P1).
- [ ] **Step 2:** FAIL. **Step 3:** viết, xóa module cũ, sửa import. **Step 4:** pytest host xanh.
- [ ] **Step 5:** `make test`, commit `feat(worker): assemble drafts from Gemini page reads and drop Tesseract parsing`.

### Task 5: Nối dây: việc sách, việc đề, hoãn khi hết lượt (`pipeline.py`, `main.py`, `db.py`)

**Files:** Modify `worker/pipeline.py` (viết lại), `worker/main.py`, `worker/db.py`, `tests/test_db.py`,
`apps/ocr-worker/scripts/accuracy.py`, `infra/docker/ocr-worker.Dockerfile` (bỏ tesseract), `apps/ocr-worker/pyproject.toml`
(bỏ pytesseract), `docs/ocr-worker.md`.

**Interfaces — Produces:**

- `pipeline.map_book(files, read, client) -> files` — mỗi doc: render, ảnh thu nhỏ 640 px, `map_pages`,
  `assign_tests`, ghi `f["pages"]`.
- `pipeline.run(test_no, book_title, files, read, store, audio_url, client, progress, transcribe) -> (draft, flags,
stats)` — chữ ký như cũ + `client`; trang đọc song song bằng `ThreadPoolExecutor(GEMINI_CONCURRENCY)`; `progress`
  chỉ gọi từ luồng chính; `QuotaExhausted`/`CallCapReached` lan ra ngoài; lỗi khác của một trang → trang đó bỏ,
  `missing_file` "Không đọc được trang N của <file>."
- `db.defer_draft(conn, id, retry_at, message)` / `db.defer_book(conn, id, retry_at, message)`: `status='queued'`,
  `heartbeat_at=retry_at`, `error=message`; `claim_*` bỏ qua `queued` có `heartbeat_at > now()`.
- `main`: cache S3 `imports/cache/<key>.json`; `QuotaExhausted` → `defer_*` với "Gemini đã hết lượt miễn phí hôm nay;
  máy sẽ tự đọc tiếp lúc HH:MM (giờ VN), phần đã đọc được giữ lại."; `process_book` gọi `map_book` rồi tạo bản nháp
  cho `tests_of`.
- `scripts.accuracy /book [tests] [--out DIR] [--cache DIR] [--max-calls N] [--audio]` — thước đo như cũ, cache cục
  bộ (mặc định `<out>/cache`), chỉ lập bản đồ doc của Test được chọn + doc test 0.

- [ ] **Step 1: test (RED)** — `test_deferred_draft_waits` (queued + heartbeat tương lai → không nhận; quá giờ →
      nhận), `test_defer_book`.
- [ ] **Step 2:** FAIL (`make test-worker`). **Step 3:** viết. **Step 4:** `make test-worker` xanh; build image mới
      (`docker compose build ocr-worker`).
- [ ] **Step 5:** `make test`, commit `feat(worker): Gemini import pipeline with resumable quota deferral`.

### Task 6: API + web

**Files:** Modify `apps/api/internal/importer/service.go` (`Create` → `ErrGemini` khi tắt), `handler.go`
(409 đã có cho `ErrGemini`), `apps/api/internal/app/app_test.go` (`setup(t, opts ...func(*config.Config))`),
`import_test.go` (sách tạo với Gemini bật; `TestImportNeedsGemini`), `apps/api/db/queries/imports.sql` (Retry đặt
`heartbeat_at = NULL` — đã có), `docs/openapi.yaml` (409 cho POST /v1/imports; `ImportFile.kind`, `pages`),
`packages/api-client`, `apps/web/app/quan-tri/nhap-de/ImportUpload.tsx`,
`apps/web/app/quan-tri/nhap-de/ban-nhap/[id]/DraftReview.tsx`, `docs/progress.md`.

- [ ] **Step 1: test (RED)** — `TestImportNeedsGemini`: POST /v1/imports không có khóa → 409 `conflict`.
- [ ] **Step 2:** FAIL. **Step 3:** sửa; web: không có Gemini → khung báo + khóa "Tải lên"; chữ "OCR" → "Gemini
      đọc"/"Đọc lại"/"chữ máy đọc". **Step 4:** `go test ./...` (TEST_DATABASE_URL), typecheck, lint.
- [ ] **Step 5:** `make test`, commit `feat(api,web): importing needs Gemini; wording for Gemini reading`.

### Task 7: Đo thật + review cuối

- [ ] Review toàn nhánh (từ `8e53130`) bằng subagent code-reviewer, một vòng sửa Critical/Important (TDD).
- [ ] Đo thật, từng đề một, không `--audio`, trần tổng 200 lượt (đã dùng ~14): bản đồ `ETS 2023 LC.pdf`, rồi Test 3,
      rồi Test 6 (`--max-calls` còn lại). Ghi số vào ledger + `docs/progress.md`; hết lượt ngày → ghi số dở dang và cách
      chạy tiếp, không lặp.
