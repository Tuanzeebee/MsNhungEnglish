# Nhập đề ETS (TOEIC) — Kế hoạch thực hiện

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cô tải nguyên thư mục sách ETS (PDF scan + MP3) lên, hệ thống tự tạo 10 đề TOEIC nháp. Cô chỉ duyệt các
chỗ bị đánh dấu rồi đăng. Học viên làm đề ở 2 chế độ: Thi thật và Ôn luyện.

**Architecture:**

- Mở rộng các bảng `exams`, `exam_sections`, `attempts` đang có. Không tạo bộ bảng đề thứ hai.
- Thêm dịch vụ `apps/ocr-worker` viết bằng Python. Worker lấy việc từ hai bảng `import_books` và `import_drafts`
  (Postgres `FOR UPDATE SKIP LOCKED`) và ghi bản nháp ở **đúng dạng JSON `exam.Input`**. Nút "Đăng" chỉ giải mã JSON
  đó rồi đi qua `Normalize` → `Validate` → `Create` như hiện tại.

**Tech Stack:**

- Go (chi, pgx, sqlc, goose)
- Next.js App Router
- Python 3.12: pymupdf, pytesseract, opencv-python-headless, faster-whisper, psycopg 3, boto3, httpx
- Tesseract 5 (eng + kor)
- Gemini REST API

**Spec:** [docs/superpowers/specs/2026-12-15-ets-import-design.md](../specs/2026-12-15-ets-import-design.md)

## Global Constraints

- Code, tên định danh và comment viết bằng tiếng Anh. Chữ hiện cho người dùng viết bằng tiếng Việt.
- Đổi route nào cũng phải sửa `docs/openapi.yaml` và chạy `make api-client`. `internal/app/openapi_test.go` phải pass.
- `GET /v1/exams/{id}` không bao giờ trả `is_correct`, `explanation` hoặc `transcript`.
- Đề có `visibility = 'members'` bị ẩn với khách chưa đăng nhập, ở cả danh sách lẫn khi mở trực tiếp (trả 404).
- Đề TOEIC: `skill = 'TOEIC'`, `minutes = 120`, `level = 'Trung cấp'`, `visibility = 'members'`, `cover = 'blue'`.
- Chế độ Ôn luyện: hạn chót phía server là `PracticeMinutes = 1440` phút.
- Part 1 và Part 2 được phép có `prompt` rỗng. Lựa chọn của chúng có `content` là "A", "B", "C", "D" (Part 2 chỉ có
  A–C).
- Ngưỡng tin cậy OCR là `70`. Việc có `heartbeat_at` cũ hơn `10 minutes` được lấy lại. Trang render ở `200` dpi.
- Mọi lời gọi Gemini chỉ nằm trong worker. Không có `GEMINI_API_KEY` thì API trả `gemini_enabled: false` và web ẩn
  mọi nút AI. Model đặt trong biến `GEMINI_MODEL`, mặc định `gemini-2.5-flash`.
- Không commit trang ETS hay file audio vào repo (đã có trong `.gitignore`). Test chỉ dùng chữ mẫu tự viết.
- Không sửa `docker-compose.prod.yml`. Chỉ ghi hướng dẫn vào `docs/`.
- Các module Python thuần (`classify`, `parse`, `answers`, `markers`, `draft`) **không được import**
  cv2/fitz/pytesseract/faster_whisper, để CI chạy pytest mà không cần dependency nặng.
- Mỗi giai đoạn A1…A7 là một commit Conventional Commit, kết thúc bằng checkpoint và đánh dấu trong
  `docs/progress.md`.

## Hợp đồng bản nháp (dùng chung cho worker, API và web)

`import_drafts.draft` (jsonb):

```json
{
  "exam": { "...": "đúng schema ExamInput sau Task 1 (title, skill, level, minutes, cover, visibility, published, audio_url, sections[])" },
  "sources": [
    { "section": 0, "question": null, "kind": "photo|passage|question", "page_key": "imports/<book>-<rand>/pages/<test>-<file>-<page>.jpg", "box": [x, y, w, h] }
  ]
}
```

- `import_drafts.flags` (jsonb) là một mảng `[{ "path": "sections[3].questions[1]", "kind": "<kind>", "message": "<tiếng Việt>" }]`.
  `kind` thuộc tập: `low_conf`, `answer_mismatch`, `answer_missing`, `missing_question`, `option_count`,
  `missing_photo`, `missing_audio_mark`, `missing_file`.
- `import_drafts.notes` (jsonb) là một mảng `[{ "path": "...", "text": "Gemini đã sửa: ate → are" }]`.

**Điều chỉnh so với spec:** ảnh trang được lưu lên S3 dưới dạng JPEG 200 dpi tại `page_key`. Màn hình duyệt cần
chúng để hiện ảnh gốc cạnh chữ OCR và để cắt lại ảnh. Task 4 phải sửa câu "Ảnh trang chỉ dùng tạm" trong spec cho
khớp.

## Review Focus

1. **Tên file macOS dạng NFD, file lạ, file trùng:** phân loại phải chuẩn hoá NFC và gom file trùng theo sha256. File
   không nhận ra thì đưa vào danh sách `unrecognized` để cô thấy, không được làm hỏng cả cuốn. Test nằm ở Task 4
   (`test_classify_nfd_and_unknown`).
2. **Đăng bản nháp còn câu thiếu đáp án:**
   - `publish` trả 422 kèm "Câu N: cần đúng 1 đáp án đúng.";
   - `publish-clean` bỏ qua bản nháp còn `flags`.
   - Test nằm ở Task 4 (`TestImportPublish`).
3. **Gọi API sai quyền:**
   - khách hoặc học viên gọi `/v1/imports*`, `/v1/import-drafts/*` → 401/403;
   - khách mở đề `members` → 404.
   - Test nằm ở Task 1 và Task 4.
4. **Ôn luyện với `parts` sai:**
   - `parts` rỗng, ngoài khoảng 1–7, hoặc dùng cho đề không phải TOEIC → 422;
   - gửi đáp án của Part không chọn → 409 `exam_changed`.
   - Test nằm ở Task 1 (`TestToeicFlow`).
5. **Worker chết giữa chừng:** bản nháp `running` có `heartbeat_at` cũ hơn 10 phút phải được lấy lại. Đồng thời hai
   worker không bao giờ cùng lấy một việc. Test nằm ở Task 3 (`test_claim_reclaims_stale`, chạy khi có
   `TEST_DATABASE_URL`).

---

## A1 — Database + API

### Task 1: Trường TOEIC, ô "Ai được xem" và chế độ làm bài

**Files:**

- Create: `apps/api/db/migrations/00007_toeic.sql`
- Modify: `apps/api/db/queries/exams.sql`, `apps/api/db/queries/attempts.sql`, rồi chạy `make sqlc` (sinh lại
  `internal/store`)
- Modify: `apps/api/internal/exam/types.go`, `service.go`, `handler.go`
- Modify: `apps/api/internal/attempt/service.go`, `handler.go`
- Modify: `docs/openapi.yaml`, rồi chạy `make api-client`
- Test: `apps/api/internal/exam/parse_test.go`, `apps/api/internal/attempt/grade_test.go`,
  `apps/api/internal/app/app_test.go`

**Interfaces:**

- Produces (Go, package `exam`):
  - `Skills` thêm `"TOEIC"`.
  - `Visibilities = []string{"public", "members"}`.
  - `Summary` thêm `Visibility string`, `AudioURL *string`.
  - `Input` thêm `Visibility string` (`json:"visibility"`, rỗng thì Normalize đặt thành `"public"`) và
    `AudioURL *string`.
  - `SectionInput` thêm `Part *int16`, `ImageURLs []string` (`json:"image_urls"`), `AudioStartMs *int32`,
    `AudioEndMs *int32`, `Transcript string`.
  - `FullSection` thêm đủ 5 trường trên.
  - `PublicSection` thêm `Part`, `ImageURLs`, `AudioStartMs`, `AudioEndMs`, **nhưng không có `Transcript`**.
  - `Service.List(ctx, includeUnpublished, signedIn bool)`.
- Produces (Go, package `attempt`):
  - `type StartOptions struct { Mode string; Parts []int16 }` (JSON `mode`, `parts`).
  - `Start(ctx, userID, examID int64, opt StartOptions) (Attempt, error)`.
  - `Attempt` thêm `Mode string`, `Parts []int16`.
  - `Result` thêm `Mode`, `Parts`, `PartScores []PartScore`, với
    `type PartScore struct { Part int16; Correct, Total int32 }` (JSON `part`, `correct`, `total`).
  - `ReviewSection` thêm `Part`, `ImageURLs`, `AudioStartMs`, `AudioEndMs`, `Transcript`.
  - `const PracticeMinutes = 1440`.
  - `ErrBadMode` → 422 với `{"mode": "..."}`.
  - `keyOf(full exam.FullExam, parts []int16) []GradeQuestion`: khi `parts` khác rỗng thì chỉ lấy section có `Part`
    nằm trong `parts`.
- Produces (HTTP):
  - `POST /v1/exams/{id}/attempts` nhận body tuỳ chọn `{"mode":"exam"|"practice","parts":[1,5]}`. Body rỗng tương
    đương `{"mode":"exam"}`.
  - Schema `AttemptResult` thêm `mode`, `parts`, `part_scores`.

- [ ] **Step 1: Viết test unit trước, cho chúng fail**

  Trong `apps/api/internal/exam/parse_test.go`:
  - Mở rộng `TestPublicHidesAnswers`: section có `Transcript: "secret-transcript"`. Sau
    `json.Marshal(full.Public())`, chuỗi JSON không được chứa `"secret-transcript"`, `"transcript"`,
    `"is_correct"`, `"secret"`.
  - Thêm các case vào `TestValidate`:
    - section `Part: 1` với `Prompt: ""` và 4 lựa chọn "A".."D" (một lựa chọn đúng) → hợp lệ;
    - section `Part: 5` với `Prompt: ""` → lỗi "thiếu nội dung câu hỏi.";
    - `Part: 8` → lỗi ở khóa `sections[0].part`;
    - `Visibility: "secret"` → lỗi ở khóa `visibility`;
    - `AudioStartMs: 5000, AudioEndMs: 1000` → lỗi ở khóa `sections[0].audio_start_ms`;
    - `Skill: "TOEIC"` mà section không có `Part` → lỗi ở khóa `sections[0].part`.

  Trong `grade_test.go` thêm `TestKeyOfFiltersParts`: exam có 2 section, Part 1 và Part 5. `keyOf(full, []int16{5})`
  chỉ trả về câu của Part 5, còn `keyOf(full, nil)` trả về cả hai.

- [ ] **Step 2: Chạy test, phải FAIL**

  Run: `cd apps/api && go test ./internal/exam ./internal/attempt`
  Expected: FAIL, compile error vì thiếu field `Transcript`/`Part`.

- [ ] **Step 3: Viết migration `00007_toeic.sql`**

  - `exams`: thêm `visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','members'))` và
    `audio_url text`.
  - Thay CHECK của `skill`: drop constraint `exams_skill_check`, rồi thêm lại với `'TOEIC'`.
  - `exam_sections`: thêm `part smallint CHECK (part BETWEEN 1 AND 7)`, `image_urls text[] NOT NULL DEFAULT '{}'`,
    `audio_start_ms integer`, `audio_end_ms integer`, `transcript text NOT NULL DEFAULT ''`.
  - `attempts`: thêm `mode text NOT NULL DEFAULT 'exam' CHECK (mode IN ('exam','practice'))` và `parts smallint[]`.
  - Phần `Down` đảo ngược tất cả. Khi khôi phục CHECK cũ của `skill`, xoá trước các dòng có `skill = 'TOEIC'`.

- [ ] **Step 4: Cập nhật query rồi chạy `make sqlc`**

  - `ListExams`: thêm `e.visibility, e.audio_url` vào SELECT, và điều kiện
    `AND (e.visibility = 'public' OR sqlc.arg(signed_in)::boolean)`.
  - `GetExam`: thêm `e.visibility, e.audio_url`.
  - `CreateExam`/`UpdateExam`: ghi thêm `visibility`, `audio_url`.
  - `CreateSection`: ghi thêm 5 cột mới.
  - `CreateAttempt`: thêm `mode`, `parts`.

- [ ] **Step 5: Sửa code Go cho các test trên pass**

  - `Validate`:
    - kiểm tra `visibility`;
    - `part` nằm trong 1..7;
    - nếu `skill == "TOEIC"` thì mọi section phải có `part`;
    - `image_urls` phải bắt đầu bằng http(s);
    - `audio_start_ms`/`audio_end_ms` phải có đủ cả hai, và start < end.
  - `QuestionInput.validate` nhận thêm tham số `allowEmptyPrompt bool` (true khi part là 1 hoặc 2).
  - `Service.Get` và `insertContent` map các cột mới.
  - `Handler.List` truyền `principal.From(ctx).UserID != 0`.
  - `Handler.GetPublic` trả 404 khi `Visibility == "members"` và người gọi là khách.
  - `attempt.Start`:
    - `mode` rỗng thì đặt thành `"exam"`;
    - `"practice"` đòi `skill == "TOEIC"` và `parts` không rỗng, mỗi phần tử nằm trong 1..7, nếu sai thì trả
      `ErrBadMode`;
    - practice dùng `PracticeMinutes` thay cho `e.Minutes`.
  - `Submit` và `Result` dùng `keyOf(full, a.Parts)`.
  - `Result`:
    - chỉ đưa vào các section thuộc `a.Parts` (khi khác rỗng);
    - tính `PartScores` cho mỗi `Part` khác nil, sắp tăng dần theo part.
  - `attempt.Handler.Start`: decode body chỉ khi `r.ContentLength != 0`.

- [ ] **Step 6: Viết integration test `TestToeicFlow` trong `app_test.go`**

  Teacher tạo đề TOEIC có `visibility: "members"`:
  - section Part 1: prompt rỗng, 4 lựa chọn "A".."D", transcript "Look at the picture";
  - section Part 5: 1 câu.

  Assertions:
  - Khách: `GET /v1/exams` không chứa đề này. `GET /v1/exams/{id}` → 404.
  - Học viên đã đăng nhập: thấy đề trong danh sách. JSON của `GET /v1/exams/{id}` không chứa `"transcript"`.
  - `POST /attempts` với `{"mode":"practice","parts":[]}` → 422.
  - Với `{"mode":"practice","parts":[9]}` → 422.
  - Với `{"mode":"practice","parts":[5]}` → 201, `deadline_at - started_at` ≈ 1440 phút.
  - Submit đáp án của câu Part 1 → 409.
  - Submit đúng câu Part 5 → `correct=1`, `total=1`, `part_scores=[{part:5,correct:1,total:1}]`, review có đúng 1
    section.
  - Một lượt làm `{"mode":"exam"}`: sau khi nộp, review có `transcript` "Look at the picture".
  - Đề `skill: "Grammar"` với `{"mode":"practice","parts":[5]}` → 422.

- [ ] **Step 7: Cập nhật `docs/openapi.yaml`**

  - `Skill` enum thêm `TOEIC`.
  - Thêm schema `Visibility`.
  - `ExamSummary` thêm `visibility`, `audio_url`.
  - `PublicSection` thêm `part`, `image_urls`, `audio_start_ms`, `audio_end_ms`.
  - `FullSection`, `SectionInput`, `ReviewSection` thêm các trường trên cùng `transcript`.
  - `ExamInput` thêm `visibility`, `audio_url`.
  - `POST /v1/exams/{id}/attempts` có `requestBody` không bắt buộc (`StartAttempt`).
  - `Attempt` thêm `mode`, `parts`.
  - `AttemptResult` thêm `mode`, `parts`, `part_scores`.

  Sau đó chạy `make api-client`.

- [ ] **Step 8: Chạy toàn bộ test**

  Run: `make test-api && make test-web && make test-mobile`
  Expected: PASS. `TestToeicFlow` chạy (không skip) khi dev postgres đang bật.

- [ ] **Step 9: Commit**

  `git commit -m "feat(api): TOEIC exams, visibility and practice mode attempts"`. Đánh dấu A1 trong
  `docs/progress.md`.

---

## A2 — Web học viên

### Task 2: Giao diện làm đề TOEIC 2 chế độ + kết quả theo Part

**Files:**

- Modify: `apps/web/app/lam-bai/[id]/ExamRunner.tsx`, `apps/web/app/ket-qua/[id]/AttemptReview.tsx`
- Create:
  - `apps/web/app/lam-bai/[id]/ToeicModePicker.tsx` (chọn chế độ ở phase `intro`);
  - `apps/web/components/ClipPlayer.tsx` (phát đoạn `[startMs, endMs)` của một file MP3);
  - `apps/web/components/SectionMedia.tsx` (ảnh + bài đọc + nút "Xem bản gốc").
- Modify:
  - `apps/web/app/(site)/phong-thi/ExamBrowser.tsx`: sau khi mount, tải lại `GET /v1/exams` qua `browserApi` để
    người đã đăng nhập thấy cả đề `members`;
  - `apps/web/components/ExamCard.tsx` + `packages/tokens` (thêm màu `skill-toeic` theo cách các màu `skill-*` đang
    được định nghĩa);
  - `apps/web/app/quan-tri/ExamAdmin.tsx`: `SKILLS` thêm `'TOEIC'`, thêm ô chọn `visibility`.
- Modify: `apps/mobile`, chỗ danh sách đề: lọc bỏ `skill === 'TOEIC'`, comment ghi
  `// TOEIC UI is in the backlog (docs/progress.md)`.

**Interfaces:**

- Consumes: các schema của Task 1 (`PublicSection.part|image_urls|audio_start_ms|audio_end_ms`,
  `ExamSummary.audio_url|visibility`, `AttemptResult.mode|parts|part_scores`, `ReviewSection.transcript`).
- Produces:
  - `ClipPlayer({ src, startMs, endMs }: { src: string; startMs: number; endMs: number })`;
  - `SectionMedia({ section }: { section: { passage?: string | null; image_urls: string[]; part?: number | null } })`.

- [ ] **Step 1: Chọn chế độ** (`ToeicModePicker`)

  Khi `exam.skill === 'TOEIC'`, phase `intro` hiện 2 thẻ:
  - "Thi thật: 200 câu · 120 phút · audio phát 1 lần";
  - "Ôn luyện": 7 checkbox Part 1–7, mặc định chọn tất cả. Không chọn Part nào thì nút Bắt đầu bị disable.

  `start()` gửi body `{ mode, parts }`. Ở chế độ practice, `questions` chỉ gồm section thuộc `parts`.

- [ ] **Step 2: Audio chế độ Thi thật**

  Một thẻ `<audio src={exam.audio_url}>` không có `controls` và chỉ có nút Phát/Tạm dừng. Mỗi `timeupdate` thì đặt
  `cur` là câu đầu tiên của section cuối cùng có `audio_start_ms <= currentTime*1000`. Comment ghi:
  `// ponytail: seeking is blocked only in the UI (backlog: chặn tua audio)`.

- [ ] **Step 3: Chế độ Ôn luyện và hiển thị câu hỏi**

  - Mỗi section có `audio_start_ms != null` thì hiện `ClipPlayer` (dùng `currentTime` và dừng ở `endMs`). Thiếu mốc
    thì không hiện nút.
  - `SectionMedia` hiện ảnh trong `image_urls` (Part 1, 3, 4). Với Part 6–7, hiện `passage` kèm nút "Xem bản gốc" để
    bật/tắt ảnh.
  - Lựa chọn có `content` trùng chữ cái của chính nó thì chỉ hiện chữ cái.

- [ ] **Step 4: Trang kết quả**

  Nếu có `part_scores`:
  - hiện "Listening x/y" (cộng Part 1–4) và "Reading x/y" (cộng Part 5–7);
  - kèm bảng theo từng Part.

  Mỗi section trong review hiện `SectionMedia`, `transcript` (nếu có) và `ClipPlayer`.

- [ ] **Step 5: Kiểm tra**

  Run: `make test-web && make test-mobile && pnpm --filter web lint`
  Expected: PASS.

  Sau đó chạy `make dev` và dùng tài khoản teacher tạo tay một đề TOEIC 3 câu (Part 1 có ảnh + audio mẫu, Part 5,
  Part 7 có passage + ảnh). Trên trình duyệt kiểm tra:
  - khách không thấy đề;
  - học viên thấy đề;
  - Thi thật: audio tự chuyển câu;
  - Ôn luyện: chỉ chọn Part 5 thì chỉ có 1 câu;
  - kết quả có bảng Part, transcript, nút nghe lại.

- [ ] **Step 6: Commit**

  `git commit -m "feat(web): TOEIC exam runner with exam and practice modes"`. Đánh dấu A2.

---

## A3 — ocr-worker, hàng đợi, tải lên

### Task 3: Bảng nhập, API quản lý và khung worker

**Files:**

- Create: `apps/api/db/migrations/00008_imports.sql`, `apps/api/db/queries/imports.sql`
- Create:
  - `apps/api/internal/importer/service.go`, `handler.go`;
  - `apps/api/internal/importer/crop.go` + `crop_test.go`.
- Modify:
  - `apps/api/internal/storage/storage.go`: `allowedTypes` thêm `application/pdf` → `.pdf` và `application/zip` →
    `.zip`; thêm `Get(ctx, key) ([]byte, error)` và `Put(ctx, key string, data []byte, contentType string) (publicURL string, err error)`;
  - `apps/api/internal/config/config.go`: `GeminiEnabled bool` = `os.Getenv("GEMINI_API_KEY") != ""`;
  - `apps/api/internal/app/app.go` (routes), `docs/openapi.yaml`, `.env.example` (`GEMINI_API_KEY=`,
    `GEMINI_MODEL=gemini-2.5-flash`).
- Create:
  - `apps/ocr-worker/pyproject.toml`;
  - `apps/ocr-worker/worker/__init__.py`, `main.py`, `db.py`, `s3.py`;
  - `apps/ocr-worker/tests/test_db.py`;
  - `infra/docker/ocr-worker.Dockerfile`.
- Modify:
  - `docker-compose.yml` (service `ocr-worker`, `depends_on` postgres và s3, env DB/S3/GEMINI);
  - `Makefile` (`test-worker`: `$(COMPOSE) run --rm ocr-worker pytest -q`, thêm vào `test`);
  - `.github/workflows/ci.yml` (job `worker`: setup-python 3.12, `pip install pytest psycopg[binary]`, `pytest`).
- Create: `docs/ocr-worker.md` (tiếng Việt). Nội dung:
  - worker làm gì;
  - các biến môi trường;
  - **đoạn service cần thêm vào `docker-compose.prod.yml`** để chủ repo tự dán vào.

**Interfaces:**

- **Migration:**
  - `import_books`:
    - `id bigint identity PK`, `title text NOT NULL`;
    - `status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','ready','failed'))`;
    - `auto_gemini boolean NOT NULL DEFAULT false`;
    - `files jsonb NOT NULL`: mảng `[{path, key, size}]`, worker bổ sung `sha256` và `kind`;
    - `unrecognized jsonb NOT NULL DEFAULT '[]'`;
    - `error text`;
    - `created_by bigint REFERENCES users ON DELETE SET NULL`, `created_at timestamptz NOT NULL DEFAULT now()`;
    - `heartbeat_at timestamptz`.
  - `import_drafts`:
    - `id`, `book_id bigint NOT NULL REFERENCES import_books ON DELETE CASCADE`, `test_no integer NOT NULL`;
    - `status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','ready','failed','gemini_queued','gemini_running','published'))`;
    - `gemini_action text CHECK (gemini_action IN ('fix','translate'))`;
    - `progress integer NOT NULL DEFAULT 0`;
    - `draft jsonb`, `flags jsonb NOT NULL DEFAULT '[]'`, `notes jsonb NOT NULL DEFAULT '[]'`;
    - `error text`, `heartbeat_at timestamptz`;
    - `exam_id bigint REFERENCES exams ON DELETE SET NULL`;
    - `updated_at timestamptz NOT NULL DEFAULT now()`;
    - `UNIQUE (book_id, test_no)`.
- **HTTP (staff).** Trong `openapi.yaml` là tag `imports`:
  - `POST /v1/imports` nhận `{title, auto_gemini, files:[{path,key,size}]}` → 201 `ImportBook`.
  - `GET /v1/imports` → `{gemini_enabled, books: ImportBook[]}`.
  - `GET /v1/imports/{id}` → `ImportBook`. Trường `drafts` gồm `[{id, test_no, status, progress, flag_count, error, exam_id}]`.
  - `POST /v1/imports/{id}/publish-clean` → `{published: int[] /* draft ids */}`.
  - `GET /v1/import-drafts/{id}` → `{id, book_id, test_no, status, draft, flags, notes}`.
  - `PUT /v1/import-drafts/{id}` nhận `{draft, flags}` → 200. Trả 409 khi status đang là `running` hoặc
    `gemini_running`.
  - `POST /v1/import-drafts/{id}/retry` → status `queued`.
  - `POST /v1/import-drafts/{id}/gemini` nhận `{action:"fix"|"translate"}` → status `gemini_queued`. Trả 409 khi
    `!GeminiEnabled`.
  - `POST /v1/import-drafts/{id}/recrop` nhận `{source_index:int, box:[x,y,w,h]}` → trả `draft` mới.
  - `POST /v1/import-drafts/{id}/publish` → 201 `FullExam`. Trả 422 với lỗi của `Validate`.
- **Go:**
  - `importer.NewService(pool *pgxpool.Pool, exams *exam.Service, files *storage.Handler, geminiEnabled bool) *Service`.
  - `importer.CropJPEG(src []byte, box [4]int) ([]byte, error)`: cắt khung, kẹp khung vào trong biên ảnh. Khung
    rỗng thì trả lỗi.
- **Python:**
  - `worker.db.claim_book(conn) -> dict | None`;
  - `worker.db.claim_draft(conn) -> dict | None`: lấy `queued`/`gemini_queued`, hoặc `running`/`gemini_running` có
    `heartbeat_at < now() - interval '10 minutes'`, theo thứ tự `id`, dùng `FOR UPDATE SKIP LOCKED LIMIT 1`. Khi
    lấy thì đặt `running`/`gemini_running` và `heartbeat_at = now()`;
  - `worker.db.heartbeat(conn, draft_id, progress: int)`;
  - `worker.db.finish_draft(conn, draft_id, draft: dict, flags: list, notes: list)` → `ready`;
  - `worker.db.fail_draft(conn, draft_id, message: str)`.
  - `worker.s3.get(key) -> bytes`, `worker.s3.put(key, data, content_type) -> str`. Hàm `put` trả URL công khai,
    ghép từ `S3_PUBLIC_URL`.
  - `worker.main.run_forever(poll_seconds=3)`: lặp `claim_book` → `claim_draft`, bọc mỗi việc trong try/except.
    Lỗi thì gọi `fail_draft` với thông báo tiếng Việt. Tới hết Task 3, xử lý một draft chỉ tạo `draft = None` kèm cờ
    `missing_file` cho file thiếu. Task 4 làm phần OCR.

- [ ] **Step 1: Viết test trước, cho chúng fail**

  - `crop_test.go` / `TestCropJPEG`: ảnh 100×50 cắt `[10,10,20,20]` → ra ảnh 20×20; `[90,40,50,50]` bị kẹp còn 10×10;
    `[0,0,0,0]` → lỗi.
  - `tests/test_db.py`, skip khi không có `TEST_DATABASE_URL`.
    - Test giả định schema đã có sẵn: integration test Go migrate DB test, và `make test` chạy `test-api` trước
      `test-worker`.
    - Mỗi test chạy `DELETE FROM import_books` ở đầu.
    - Trong compose, `TEST_DATABASE_URL` của ocr-worker trỏ tới `postgres:5432/msnhung_test`.
    - `test_claim_reclaims_stale`: draft `running` có `heartbeat_at = now() - 11 minutes` thì được lấy. Draft có
      heartbeat 1 phút trước thì không.
    - `test_claim_is_exclusive`: hai connection cùng gọi `claim_draft` thì nhận 2 id khác nhau, hoặc một bên nhận
      `None`.

- [ ] **Step 2: Chạy test, phải FAIL**

  Run: `cd apps/api && go test ./internal/importer`, rồi `make test-worker`.
  Expected: FAIL.

- [ ] **Step 3: Cài đặt migration, query, service, handler, route, storage, config, worker và Dockerfile**

  `ocr-worker.Dockerfile`:
  - `FROM python:3.12-slim`;
  - `apt-get install -y tesseract-ocr tesseract-ocr-kor`;
  - `pip install .`;
  - `CMD ["python","-m","worker.main"]`.

- [ ] **Step 4: Viết integration test `TestImportAPI`**

  - Khách gọi `GET /v1/imports` → 401. Học viên gọi → 403.
  - Teacher `POST /v1/imports` → 201 với `status: "queued"`.
  - `GET /v1/imports` có `gemini_enabled: false`.
  - `POST /v1/import-drafts/{id}/gemini` → 409. Draft được chèn thẳng bằng SQL trong test.

- [ ] **Step 5: Chạy test**

  Run: `make test-api && make test-worker`
  Expected: PASS.

- [ ] **Step 6: Commit**

  `git commit -m "feat(api,worker): import queue tables, staff import API and ocr-worker skeleton"`.

### Task 4: Phân loại file + trang tải lên + màn hình tổng quan cuốn sách

**Files:**

- Create: `apps/ocr-worker/worker/classify.py`, `apps/ocr-worker/tests/test_classify.py`
- Modify: `apps/ocr-worker/worker/main.py` (xử lý book)
- Create:
  - `apps/web/app/quan-tri/nhap-de/page.tsx`, `ImportUpload.tsx`;
  - `apps/web/app/quan-tri/nhap-de/[id]/page.tsx`, `BookOverview.tsx`.
- Modify: `apps/web/app/quan-tri/ExamAdmin.tsx` (thêm link "Nhập đề ETS")
- Modify: `docs/superpowers/specs/2026-12-15-ets-import-design.md` (sửa câu về ảnh trang, xem "Hợp đồng bản nháp")
- Test: `apps/api/internal/app/app_test.go` (`TestImportPublish`)

**Interfaces:**

- `classify(files: list[dict]) -> tuple[dict[int, dict[str, list[dict]]], list[str]]` (hàm thuần).
  - Input: `[{path, key, size, sha256}]`.
  - Output: `({test_no: {kind: [file,...]}}, unrecognized_paths)`.
  - `kind` thuộc tập `exam_pdf`, `key_listening`, `key_reading`, `transcript`, `solution_lc`, `solution_rc`,
    `audio`.
  - Quy tắc:
    - chuẩn hoá NFC rồi so sánh không phân biệt hoa thường và không dấu;
    - số test lấy từ đoạn `Test N` trong đường dẫn;
    - file trùng `sha256` chỉ giữ một bản;
    - file đáp án dùng chung không có test riêng thì đưa vào `test_no = 0`, nghĩa là "chung cho cả sách";
    - `ETS 2023 LC.pdf` nằm ở gốc, không thuộc thư mục `Test N` → `unrecognized`.
- Book job trong `main.py`:
  - tải từng file, tính `sha256`, gọi `classify`;
  - ghi `files[*].kind` và `unrecognized`;
  - mỗi test 1..N có file thì `INSERT` một `import_drafts`;
  - book chuyển sang `ready`.
- `publish(draftID)` (Go):
  - giải mã `draft.exam` vào `exam.Input`, rồi `Normalize`, `Validate`;
  - lỗi thì trả 422 với map lỗi;
  - hợp lệ thì gọi `exams.Create`, ghi `exam_id`, chuyển status `published`.
- `publish-clean`: các draft có `status = 'ready' AND flags = '[]'` lần lượt được publish. Draft nào lỗi thì bỏ qua và
  không chặn các draft khác.

- [ ] **Step 1: Viết test trước, cho chúng fail**

  `test_classify.py` dựng danh sách đường dẫn giống thư mục thật, tên đặt ở dạng **NFD**
  (`unicodedata.normalize('NFD', ...)`):
  - `Đề ETS 2023/Test 3/ĐỀ.pdf` → `{3: {"exam_pdf": [...]}}`;
  - 8 file `Test N/ĐÁP ÁN ACBD LISTENING.pdf` cùng sha → còn một file, nằm ở `0: {"key_listening": [...]}`;
  - `Test 2/Đáp án Reading.jpg` → `2: {"key_reading": [...]}`;
  - `Test 10/Lời giải RC Part 5 - 6.pdf` và `Lời giải RC Part 7.pdf` → `10: {"solution_rc": [2 files]}`;
  - `.DS_Store` bị bỏ qua hẳn, không vào `unrecognized`;
  - `ETS 2023 LC.pdf` và `notes.docx` → `unrecognized`.

  Đặt tên test là `test_classify_nfd_and_unknown`.

  `TestImportPublish`: chèn bằng SQL một draft `ready` có `draft.exam` là đề TOEIC 2 câu, `flags = []`, cùng một draft
  có câu không có lựa chọn đúng.
  - `POST /v1/import-drafts/{bad}/publish` → 422, lỗi chứa "cần đúng 1 đáp án đúng.";
  - `POST /v1/imports/{book}/publish-clean` → `published` chỉ chứa draft tốt, đề tạo ra có `visibility: "members"`;
  - publish lại draft đã `published` → 409.

- [ ] **Step 2: Chạy test, phải FAIL**

  Run: `make test-worker && make test-api`
  Expected: FAIL.

- [ ] **Step 3: Cài đặt `classify`, book job và `publish`/`publish-clean`**

- [ ] **Step 4: Web `/quan-tri/nhap-de`**

  - `<input type="file" webkitdirectory multiple>` cùng một ô chọn `.zip`.
  - Bỏ qua `.DS_Store`.
  - Mỗi file: gọi `POST /v1/uploads/presign` (content type suy ra từ đuôi file), rồi `PUT` lên S3.
  - Thanh tiến độ theo số byte đã tải.
  - Tải xong thì gọi `POST /v1/imports` với `path = file.webkitRelativePath` và chuyển sang trang tổng quan.
  - Ô "Tự nhờ Gemini sửa các chỗ nghi ngờ" chỉ hiện khi `gemini_enabled`.

  Worker: file `.zip` được giải nén trong book job trước bước `classify`, dùng các entry bên trong làm `path`.

- [ ] **Step 5: Web `/quan-tri/nhap-de/[id]`**

  - Bảng các test: số test, trạng thái, %, số chỗ cần xem, lỗi.
  - Nút Duyệt, Đăng, Chạy lại.
  - Nút "Đăng tất cả đề đã sạch".
  - Danh sách `unrecognized`.
  - Tự tải lại mỗi 3 giây khi còn draft ở trạng thái `queued`/`running`/`gemini_*`.

- [ ] **Step 6: Kiểm tra**

  Run: `make test`
  Expected: PASS.

  Chạy thật bằng `make dev`, tải cả thư mục "Đề ETS 2023". Kỳ vọng:
  - thấy 10 test với đúng các file thiếu (Test 1/2 không có ĐỀ, Test 9 không có audio);
  - `ETS 2023 LC.pdf` nằm trong danh sách không nhận ra.

- [ ] **Step 7: Commit**

  `git commit -m "feat: upload a whole ETS book folder and classify its files"`. Đánh dấu A3.

---

## A4 — Dây chuyền OCR

### Task 5: Tách câu hỏi, đáp án 2 nguồn, cắt ảnh, dựng bản nháp

**Files:**

- Create (module nặng, chỉ chạy trong Docker):
  - `apps/ocr-worker/worker/pages.py`: `render_pages(pdf: bytes, dpi=200) -> list[np.ndarray]`. Áp dụng `/Rotate`
    qua PyMuPDF. Trang có `width > height * 1.2` thì cắt đôi trái/phải. Còn sai chiều thì dùng Tesseract OSD
    (`--psm 0`) để xoay.
  - `apps/ocr-worker/worker/ocr.py`: `ocr_lines(img, page_no) -> list[Line]` qua `pytesseract.image_to_data`, ngôn
    ngữ `eng+kor`, gom theo `(block, par, line)`. Bỏ dòng có ký tự Hangul (U+AC00–U+D7A3, U+1100–U+11FF,
    U+3130–U+318F). Hàm `red_mask_lines(img, page_no) -> list[Line]` lọc màu HSV đỏ (H ≤ 10 hoặc ≥ 170, S ≥ 80,
    V ≥ 80) rồi OCR riêng vùng đỏ.
  - `apps/ocr-worker/worker/crops.py`: `photo_boxes(img) -> list[Box]` lấy contour OpenCV có diện tích ≥ 4% trang và
    ít chữ bên trong; `passage_box(lines, group) -> Box`.
- Create (module thuần, có test):
  - `apps/ocr-worker/worker/parse.py`;
  - `apps/ocr-worker/worker/answers.py`;
  - `apps/ocr-worker/worker/draft.py`;
  - `apps/ocr-worker/tests/test_parse.py`, `test_answers.py`, `test_draft.py`.
- Create: `apps/ocr-worker/scripts/accuracy.py`; Makefile `worker-accuracy d=<thư mục>` (mount thư mục, chỉ đọc).
- Modify: `apps/ocr-worker/worker/main.py`: xử lý draft theo thứ tự render, OCR, parse, answers, crops, build, rồi
  upload ảnh trang và ảnh cắt. Gọi `heartbeat` sau mỗi trang.

**Interfaces:**

- `@dataclass Line(text: str, conf: float, x: int, y: int, w: int, h: int, page: int)`, khai báo trong `parse.py`
  (module thuần, `ocr.py` import lại).
- `@dataclass Box(page: int, x: int, y: int, w: int, h: int)`.
- `parse_questions(lines: list[Line], page_width: int) -> list[Group]`, với:
  - `@dataclass Group(part: int | None, first: int, last: int, header: str, passage_lines: list[Line], questions: list[ParsedQuestion])`;
  - `@dataclass ParsedQuestion(number: int, prompt: str, options: list[str], min_conf: float, lines: list[Line])`.
  - Quy tắc:
    - sắp dòng theo cột: `x < page_width/2` là cột trái, cột trái đi trước, rồi sắp theo `y`;
    - `^PART\s+([1-7])` mở Part;
    - `^Questions\s+(\d+)\s*[-–]\s*(\d+)\s+refer` mở nhóm;
    - `^(\d{1,3})\.\s*(.*)` mở câu;
    - `^\(([A-D])\)\s*(.*)` mở lựa chọn;
    - dòng tiếp theo nối vào phần tử đang mở;
    - Part được suy ra từ số câu khi thiếu tiêu đề: 1–6 → 1, 7–31 → 2, 32–70 → 3, 71–100 → 4, 101–130 → 5,
      131–146 → 6, 147–200 → 7.
- `parse_key_grid(text: str) -> dict[int, dict[int, str]]`, map `{test_no: {q: "A".."D"}}`:
  - tách theo tiêu đề `TEST\s*(\d+)`;
  - mỗi ô dạng `(\d{1,3})\s*\(?([A-D0])\)?` (ký tự `0` đọc thành `D`);
  - bỏ số câu nằm ngoài 1..200 (ví dụ `460`);
  - với Reading, số câu nằm trong 101..200.
- `answers_from_red(lines: list[Line]) -> dict[int, str]`: dòng đỏ bắt đầu bằng `(X)` gán cho câu đang mở gần nhất
  phía trên.
- `split_transcript(lines: list[Line], firsts: list[int]) -> dict[int, str]` (thuần, trong `parse.py`):
  - dòng chỉ gồm một số `N` thuộc `firsts`, hoặc dòng `N-M`/`Questions N-M` trong đó `N` thuộc `firsts`, mở khối
    mới;
  - các dòng tiếng Anh sau đó, kể cả nhãn người nói như `W-Am`, `M-Cn`, được nối bằng `\n` cho tới khối tiếp theo.
  - Kết quả là tham số `transcripts` của `build_draft`.
  - Test: `test_split_transcript`. Các dòng `["4", "W-Am", "(A) A fence is being painted in a park.", "5", "M-Au", "(A) A carpet is being rolled up."]`
    với `firsts=[4,5]` cho `{4: "W-Am\n(A) A fence is being painted in a park.", 5: "M-Au\n(A) A carpet is being rolled up."}`.
- `merge_answers(key: dict[int,str], red: dict[int,str], numbers: list[int]) -> tuple[dict[int,str], list[dict]]`:
  - hai nguồn khớp, hoặc chỉ một nguồn có thì nhận;
  - chỉ một nguồn có thì thêm cờ `low_conf` với message "Đáp án chỉ có 1 nguồn";
  - lệch nhau thì lấy nguồn bảng đáp án và thêm cờ `answer_mismatch`;
  - không nguồn nào có thì thêm cờ `answer_missing`.
- `build_draft(test_no: int, book_title: str, groups: list[Group], answers: dict[int,str], images: dict[tuple[int,int], list[str]], transcripts: dict[int,str], audio_url: str | None, missing: list[str]) -> tuple[dict, list[dict]]`:
  - trả về `({"exam": ExamInput, "sources": [...]}, flags)`;
  - tiêu đề là `f"{book_title} – Test {test_no}"`;
  - lựa chọn Part 1/2 là "A".."D" (Part 2 là "A".."C"), prompt rỗng;
  - `transcript` của nhóm Listening lấy từ `transcripts`;
  - **sinh cờ** theo danh sách ở spec §7 mục 8:
    - `missing_question` cho mỗi số câu trong 1..200 không có;
    - `option_count` khi số lựa chọn khác 4 (Part 2 khác 3);
    - `missing_photo` khi Part 1 không có ảnh;
    - `low_conf` khi `min_conf < 70`;
    - `missing_file` cho mỗi phần tử của `missing`.
  - Đường dẫn trong cờ có dạng `sections[i].questions[j]`, khớp khóa lỗi của `Validate`.
- **Thiếu file ĐỀ:** các nhóm Listening dựng từ `parse_questions` của dòng OCR Transcript đã bỏ tiếng Hàn. Transcript
  có câu hỏi Part 3/4 cùng các lựa chọn. Phần Reading thì thêm cờ `missing_file` "Thiếu file đề Reading".

- [ ] **Step 1: Viết test trước, cho chúng fail**

  Fixture là các `Line` tự viết, lấy theo đúng chữ OCR của lần chạy thử trong spec:
  - `test_parse_two_columns`: các dòng 155–157 với 155/156 ở cột trái và 157 ở cột phải, cùng header
    `Questions 155-157 refer to the following notice.` Kỳ vọng 1 nhóm, `first=155`, `last=157`, 3 câu, mỗi câu 4
    lựa chọn. Câu 156 có prompt
    `"In what situation will passengers be provided free refreshments?"` (2 dòng được nối). Part là 7.
  - `test_parse_option_continuation`: dòng `(A) If the flight is delayed more than one` rồi dòng `hour` →
    `"If the flight is delayed more than one hour"`.
  - `test_parse_part2_three_options`: câu 7 có `(A)`–`(C)` → 3 lựa chọn, Part 2.
  - `test_key_grid_noise`: chuỗi gồm `"1 (D) 2 (C) 3 (B) 4 (C) 5 (D) 1 (B) 2 (D)"`, `"56 (A) 57(B) 58 (A) 59(C) 460 (B)"`,
    `"91 (0D) 92(D)"` dưới hai tiêu đề `TEST 1` và `TEST 2`. Kỳ vọng `{1: {1:"D", ..., 57:"B", 59:"C", 91:"D"}}`,
    không có khóa 460. `test 1` câu 60 bị thiếu, để `merge_answers` xử lý.
  - `test_merge_answers`:
    - key `{1:"A",2:"B"}`, red `{1:"A",2:"C",3:"D"}`, numbers `[1,2,3,4]`;
    - kỳ vọng answers `{1:"A",2:"B",3:"D"}`;
    - cờ gồm `answer_mismatch` ở câu 2, `low_conf` ở câu 3, `answer_missing` ở câu 4.
  - `test_build_draft_validates_shape`: nhóm Part 1 có 1 câu, Part 5 có 1 câu, đủ đáp án và ảnh.
    - JSON `exam` có `skill:"TOEIC"`, `minutes:120`, `visibility:"members"`;
    - Part 1 có `prompt:""` và đúng một lựa chọn `is_correct`;
    - `flags` chỉ gồm `missing_question` cho 198 câu còn lại.
  - `test_build_draft_flags_missing_photo`: Part 1 không có ảnh → có cờ `missing_photo`.

- [ ] **Step 2: Chạy test, phải FAIL**

  Run: `make test-worker`
  Expected: FAIL.

- [ ] **Step 3: Cài đặt `parse.py`, `answers.py`, `draft.py` cho tới khi test pass**

- [ ] **Step 4: Cài đặt `pages.py`, `ocr.py`, `crops.py` và luồng xử lý draft trong `main.py`**

  - Ảnh trang được upload lên `imports/<book_id>-<rand12>/pages/...`.
  - Ảnh cắt được upload lên `imports/<book_id>-<rand12>/crops/<draft_id>-<n>.jpg`.

- [ ] **Step 5: Script `accuracy.py`**

  Chạy toàn bộ dây chuyền trên thư mục được mount, không ghi DB hay S3. Với mỗi test, in ra:
  - số câu tách được trên 200;
  - % câu không có cờ;
  - % đáp án hai nguồn khớp;
  - số cờ theo từng `kind`.

  Run: `make worker-accuracy d="<đường dẫn thư mục Đề ETS 2023>"`
  Expected (nghiệm thu): Test 3 và Test 10 có ít nhất 95% câu không cờ, và ít nhất 98% đáp án khớp. Nếu chưa đạt,
  dừng lại và báo số liệu cho người dùng. Không được hạ ngưỡng.

- [ ] **Step 6: Commit**

  `git commit -m "feat(worker): OCR pipeline with two-source answers and crops"`. Đánh dấu A4.

---

## A5 — Mốc audio

### Task 6: Tìm mốc từng câu bằng whisper

**Files:**

- Create:
  - `apps/ocr-worker/worker/markers.py` (thuần) + `tests/test_markers.py`;
  - `apps/ocr-worker/worker/audio.py`: `transcribe_words(mp3: bytes) -> list[Word]` qua faster-whisper `base.en`,
    `device="cpu"`, `compute_type="int8"`, `word_timestamps=True`.
- Modify:
  - `apps/ocr-worker/worker/main.py`: điền `audio_start_ms`/`audio_end_ms` cho các section Part 1–4, đặt
    `exam.audio_url` là URL của file audio;
  - `infra/docker/ocr-worker.Dockerfile`: tải sẵn model `base.en` khi build image.

**Interfaces:**

- `@dataclass Word(text: str, start_ms: int, end_ms: int)`.
- `find_markers(words: list[Word], groups: list[tuple[int, int]]) -> tuple[dict[int, tuple[int, int]], list[int]]`:
  - nhận `groups` là các cặp `(first, last)` của Part 1–4;
  - trả về `({first: (start_ms, end_ms)}, missing_firsts)`.
  - Quy tắc:
    - chuẩn hoá từ: viết thường, bỏ dấu câu, đổi số viết bằng chữ ("seven", "thirty-two") thành số;
    - mốc của câu đơn (Part 1–2) là chuỗi `number N`;
    - mốc của nhóm (Part 3–4) là `questions N through M`;
    - `end_ms` của một nhóm là `start_ms` của nhóm kế tiếp; nhóm cuối kết thúc ở `end_ms` của từ cuối cùng;
    - nhóm không tìm thấy mốc thì đưa vào `missing_firsts`, và `main.py` thêm cờ `missing_audio_mark`.

- [ ] **Step 1: Viết test trước, cho chúng fail**

  - `test_markers_numbers`: các từ `["Number","7.", ...,"Number","eight", ...,"Questions","32","through","34", ...]`
    có mốc giờ cho sẵn. `groups=[(7,7),(8,8),(32,34)]` thì `7 → (t7, t8)`, `8 → (t8, t32)`, `32 → (t32, last_end)`.
  - `test_markers_missing`: không có "Number 8" → `missing_firsts == [8]`. Mốc của câu 7 kéo dài tới mốc tìm được tiếp
    theo.

- [ ] **Step 2: Chạy test, phải FAIL**

  Run: `make test-worker`
  Expected: FAIL.

- [ ] **Step 3: Cài đặt `markers.py`, `audio.py` và ghép vào `main.py`**

- [ ] **Step 4: Kiểm tra**

  Run: `make test-worker` → PASS. Chạy thật với Test 3 rồi mở chế độ Ôn luyện Part 1–4. Mỗi nút Nghe lại phải bắt
  đầu đúng ở câu đó, lệch không quá khoảng 1 giây.

- [ ] **Step 5: Commit**

  `git commit -m "feat(worker): per-question audio markers with faster-whisper"`. Đánh dấu A5.

---

## A6 — Màn hình duyệt

### Task 7: Duyệt và sửa bản nháp, cắt lại ảnh, chỉnh mốc audio, đăng

**Files:**

- Create:
  - `apps/web/app/quan-tri/nhap-de/ban-nhap/[id]/page.tsx`;
  - `DraftReview.tsx`: bố cục chung, lọc "chỉ câu bị đánh dấu" / "tất cả", lưu bằng `PUT`;
  - `QuestionEditor.tsx`: sửa prompt, lựa chọn, đáp án đúng; ảnh trang gốc hiển thị cạnh bên;
  - `CropEditor.tsx`: kéo khung trên ảnh trang theo toạ độ gốc, gọi `recrop`;
  - `AudioMarkEditor.tsx`: ô nhập mm:ss.s, nút nghe thử bằng `ClipPlayer`.
- Modify: `apps/web/app/quan-tri/nhap-de/[id]/BookOverview.tsx` (link tới trang duyệt)

**Interfaces:**

- Consumes:
  - `GET`/`PUT /v1/import-drafts/{id}`, `POST .../recrop`, `POST .../publish`, `POST .../retry` (Task 3/4);
  - `ClipPlayer` (Task 2);
  - hợp đồng bản nháp.
- Quy tắc gỡ cờ (phía web):
  - Khi cô sửa một câu, xoá các cờ có `path` trùng câu đó và có `kind` thuộc `low_conf`, `answer_mismatch`,
    `answer_missing`, `option_count`.
  - Cắt lại ảnh thì xoá `missing_photo` của section đó. Điền mốc thì xoá `missing_audio_mark`.
  - Cờ `missing_question`/`missing_file` chỉ mất khi cô bấm "Đã kiểm tra".
  - Mọi thao tác gỡ cờ được gửi kèm trong `PUT {draft, flags}`.

- [ ] **Step 1: Cài đặt các component trên**

  - "Tạo đề" gọi `publish`. Lỗi 422 được map về đúng câu, theo khóa `sections[i].questions[j]`, và cuộn tới câu đó.
  - Nút [Gemini kiểm tra] và [Dịch lời giải] chỉ hiện khi `gemini_enabled`. Ở Task 7 hai nút này chỉ gọi endpoint
    `gemini` và hiện trạng thái chờ.

- [ ] **Step 2: Kiểm tra**

  Run: `make test-web && pnpm --filter web lint`
  Expected: PASS.

  Trên trình duyệt với bản nháp Test 3 thật:
  - sửa một câu thì cờ của câu đó mất;
  - kéo lại khung ảnh Part 1 thì ảnh mới hiện ra;
  - chỉnh mốc audio rồi nghe thử;
  - "Tạo đề" ra được đề làm được ở cả 2 chế độ;
  - từ trang tổng quan, "Đăng tất cả đề đã sạch" chỉ đăng các test sạch.

- [ ] **Step 3: Commit**

  `git commit -m "feat(web): import draft review screen with crop and audio mark editing"`. Đánh dấu A6.

---

## A7 — Gemini

### Task 8: Sửa chỗ nghi ngờ + dịch lời giải

**Files:**

- Create: `apps/ocr-worker/worker/gemini.py`, `apps/ocr-worker/tests/test_gemini.py`
- Modify:
  - `apps/ocr-worker/worker/main.py`: xử lý `gemini_running` theo `gemini_action`. Nếu `auto_gemini` bật, chạy `fix`
    ngay sau OCR;
  - `apps/web/.../DraftReview.tsx`: hiện `notes`.

**Interfaces:**

- `call_gemini(parts: list[dict], schema: dict) -> dict`:
  - gửi `POST https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent` qua `httpx`;
  - khóa API đặt trong header `x-goog-api-key`;
  - `generationConfig.responseMimeType = "application/json"`, `responseSchema = schema`;
  - timeout 60 giây; lỗi 429/5xx thì thử lại 2 lần (chờ 2 giây, rồi 8 giây).
- `fix_question(image_jpeg: bytes, question: dict) -> tuple[dict, str | None]`:
  - gửi ảnh cắt vùng câu hỏi lấy từ `sources` cùng JSON câu hỏi hiện tại;
  - trả về câu đã sửa, kèm ghi chú dạng `"Gemini đã sửa: <cũ> → <mới>"` hoặc `None` nếu không đổi gì.
- `diff_note(old: dict, new: dict) -> str | None` (thuần): liệt kê các từ bị đổi trong prompt và lựa chọn, tối đa 3
  thay đổi.
- `translate_group(transcript: str, explanations: list[str]) -> list[str]`: dịch sang tiếng Việt, giữ nguyên thuật
  ngữ tiếng Anh trong ngoặc.
- Xử lý theo action:
  - `fix` chỉ chạy cho các câu có cờ `low_conf`, `answer_mismatch`, `answer_missing`, `option_count`. Gemini trả về
    thành công thì gỡ cờ của câu đó và thêm vào `notes`. Gemini lỗi thì giữ cờ và thêm note
    `"Gemini chưa kiểm tra được"`.
  - `translate` ghi bản dịch vào `explanation` của từng câu và thêm note `"Đã dịch bằng Gemini — cần duyệt"`.
  - Xong thì draft trở về `ready`.

- [ ] **Step 1: Viết test trước, cho chúng fail**

  - `test_diff_note`: prompt `"delays ate situations"` → `"delays are situations"` cho
    `"Gemini đã sửa: ate → are"`. Không có thay đổi thì trả `None`.
  - `test_call_gemini_retries`: dùng `httpx.MockTransport`, lần đầu 429 rồi 200 → trả JSON. Ba lần 500 liên tiếp thì
    raise.
  - `test_fix_keeps_flag_on_error`: thay `call_gemini` bằng hàm luôn raise. Hàm xử lý `fix` phải giữ nguyên cờ và thêm
    note `"Gemini chưa kiểm tra được"`.

- [ ] **Step 2: Chạy test, phải FAIL**

  Run: `make test-worker`
  Expected: FAIL.

- [ ] **Step 3: Cài đặt `gemini.py` và các nhánh trong `main.py`, hiện `notes` trên web**

- [ ] **Step 4: Kiểm tra**

  Run: `make test`
  Expected: PASS.

  Nếu người dùng có khóa (họ tự đặt `GEMINI_API_KEY` trong `.env`, Claude không đọc file `.env`), chạy thử
  `fix` và `translate` trên một test. Không có khóa thì kiểm tra rằng mọi nút AI đều bị ẩn.

- [ ] **Step 5: Commit**

  `git commit -m "feat(worker): Gemini fix-up of flagged questions and explanation translation"`. Đánh dấu A7.

---

## Sau khi xong A7

- Chạy review toàn nhánh bằng subagent `code-reviewer`.
- Đọc lại backlog trong `docs/progress.md`: quy đổi điểm, app mobile, chặn tua audio, phần C, phần B.
