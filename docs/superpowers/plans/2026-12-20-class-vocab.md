# Từ vựng theo lớp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cô nhập kho từ, tạo lớp, kiểm từ theo buổi với mốc tiến độ do server giữ. Học sinh học flashcard theo lớp.
Làm sau cùng: học sinh xin học ghép hoặc chuyển lớp.

**Architecture:**

- Kho từ dùng lại `vocab_sets` / `vocab_words`, thêm cờ `public` và cột `family`.
- Gói Go mới `internal/class` giữ lớp, thành viên, buổi kiểm tra và (L5) yêu cầu.
- Web có các trang quản trị mới dưới `/quan-tri/tu-vung` và `/quan-tri/lop`, và trang học sinh `/lop-cua-toi` dùng
  lại `VocabTrainer`.
- Logic thuần (chia đoạn, điều hướng thẻ) nằm trong file `.ts` riêng, có file `.check.ts`.

**Tech Stack:** Go chi + pgx + sqlc + goose, Next.js 16 + React 19 + Tailwind v4, Python 3.12 (worker, chỉ cho
script chuyển PDF). Không thêm thư viện nào.

**Spec:** `docs/superpowers/specs/2026-12-20-class-vocab-design.md`

## Global Constraints

- Code, tên biến, comment bằng tiếng Anh. Chữ trên giao diện và tài liệu bằng tiếng Việt.
- Mỗi route mới phải có trong `docs/openapi.yaml`, rồi chạy `make api-client` (`internal/app/openapi_test.go` kiểm).
- `httpx.Decode` từ chối trường lạ. Lỗi theo bảng trong `apps/api/CLAUDE.md`. Không phải thành viên lớp thì trả
  **404**, không phải 403.
- CORS chỉ mở GET/POST/PUT/DELETE: **không dùng PATCH**.
- Không sửa migration đã commit. Migration mới phải chạy được up → down → up.
- Không đọc hay sửa `.env`. Không `git push`, không sửa `legacy-html/`, không xoá dữ liệu trong DB dev.
- **Không gọi OpenAI** cho tới khi người dùng đồng ý chi phí ở Task 4, bước 5.
- Không commit `từ vựng.pdf` hay file CSV từ vựng.
- Màu lấy từ token (`brand`, `brand-soft`, `tint-*`…), không viết mã hex. Dữ liệu thử ghi `[Dữ liệu mẫu]`.
- Giới hạn từ spec:
  - tối đa 5000 dòng, mỗi ô tối đa 500 ký tự;
  - `batch_size` từ 1 đến 200, mặc định 20;
  - tìm học sinh trả tối đa 20 kết quả;
  - lịch sử 30 buổi gần nhất;
  - giờ Việt Nam là `time.FixedZone("ICT", 7*3600)`.
- Mỗi task một commit, Conventional Commits, kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Tick `docs/progress.md` (L1…L5) khi xong phần tương ứng.

## Review Focus

1. **Bấm "Kết thúc buổi" hai lần** (mạng chậm, bấm lại) thì mốc không được nhảy hai đoạn. `GREATEST(progress, to)`
   lo phần này. Có test ở Task 7. Nút cũng phải khoá khi đang gửi (Task 9).
2. **Bảng dán từ Excel** có ô xuống dòng trong ngoặc kép, dấu `;` hay `,` trong câu ví dụ, BOM ở đầu, dòng trống ở
   cuối. Không dòng nào được lệch cột (Task 1).
3. **Đổi kho từ của lớp sang kho ngắn hơn mốc hiện tại** thì trả 422, không để `progress > số từ` (Task 5).
4. **Học sinh bị bỏ khỏi lớp mà vẫn mở link `/lop-cua-toi/{id}`** thì nhận 404 và trang báo "Không tìm thấy lớp",
   không lộ từ (Task 8 và 10).
5. **Kho có số từ không chia hết cho 20** (ví dụ 1195): đoạn cuối là 1181–1195, buổi cuối kiểm đúng 15 từ, rồi báo
   "Đã học hết" (Task 7 và 9).

## Cấu trúc file

| File                                                                      | Việc                                                             |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `apps/api/db/migrations/00013_class_vocab.sql` (mới)                      | `public`, `family`, `classes`, `class_members`, `class_sessions` |
| `apps/api/db/migrations/00014_class_requests.sql` (mới, L5)               | `class_requests`                                                 |
| `apps/api/db/queries/vocab.sql`                                           | Lọc `public`, kho của cô                                         |
| `apps/api/db/queries/classes.sql` (mới)                                   | Lớp, thành viên, buổi, yêu cầu                                   |
| `apps/api/internal/vocab/parse.go` + `parse_test.go` (mới)                | Đọc bảng dán / CSV                                               |
| `apps/api/internal/vocab/manage.go` (mới)                                 | Kho từ của cô: service + handler                                 |
| `apps/api/internal/class/{types,service,handler}.go` (mới)                | Lớp, buổi, quyền xem, yêu cầu                                    |
| `apps/api/internal/app/app.go`                                            | Gắn route                                                        |
| `apps/api/internal/app/class_test.go` (mới)                               | Test tích hợp                                                    |
| `docs/openapi.yaml`, `packages/api-client/src/schema.d.ts`                | Hợp đồng API                                                     |
| `apps/ocr-worker/worker/vocab_pdf.py` + `scripts/vocab_pdf.py` + test     | Chuyển PDF một lần                                               |
| `apps/web/lib/ranges.ts` + `apps/web/lib/ranges.check.ts` (mới)           | Chia đoạn, đoạn buổi tới                                         |
| `apps/web/app/quan-tri/tu-vung/{page,DeckImport}.tsx` (mới)               | Kho từ                                                           |
| `apps/web/app/quan-tri/lop/page.tsx`, `lop/[id]/page.tsx` (mới)           | Danh sách lớp, chi tiết lớp                                      |
| `apps/web/app/quan-tri/lop/[id]/kiem-tra/{page,CheckRunner,deck}.tsx/.ts` | Màn hình kiểm tra + `deck.check.ts`                              |
| `apps/web/app/(site)/lop-cua-toi/page.tsx`, `[id]/page.tsx` (mới)         | Trang học sinh                                                   |
| `apps/web/app/quan-tri/yeu-cau/page.tsx` (mới, L5)                        | Duyệt yêu cầu                                                    |
| `apps/web/app/quan-tri/AdminShell.tsx`, `components/Header.tsx`           | Menu                                                             |
| `apps/web/app/(site)/tu-vung/VocabTrainer.tsx`                            | Ẩn dải chọn bộ khi chỉ có 1 bộ, hiện "Họ của từ"                 |
| `Makefile`                                                                | Thêm hai file `.check.ts` vào `test-web`                         |

---

## L1 — Kho từ

### Task 1: Đọc bảng dán / CSV

**Files:** Create `apps/api/internal/vocab/parse.go`, `apps/api/internal/vocab/parse_test.go`. Modify
`apps/api/internal/vocab/vocab.go` (thêm `Family` vào `Word`).

**Interfaces:**

- Produces:
  - `type Word struct{ …; Family string \`json:"family"\` }` (giữ các trường cũ);
  - `type RowError struct{ Row int \`json:"row"\`; Message string \`json:"message"\` }`;
  - `func ParseTable(text string) ([]Word, []RowError)`;
  - `const MaxRows = 5000`, `const MaxCell = 500`.
- Cột theo thứ tự: STT, Từ, Nghĩa, Họ của từ, Từ loại, Phiên âm, Ví dụ. STT bị bỏ qua. Thiếu cột cuối thì coi là
  rỗng.

- [ ] **Step 1: Viết test bảng `TestParseTable`** (table-driven). Các trường hợp và kết quả mong đợi:
  - Tab, 2 dòng `"1\tgovernment\tchính phủ\t\tn.\t/ˈɡʌvənmənt/\tShe has resigned from the Government."` → 2 `Word`,
    với `PartOfSpeech == "n."` và `IPA == "/ˈɡʌvənmənt/"`.
  - Dấu phẩy, ô ví dụ trong ngoặc kép có dấu phẩy và xuống dòng `"a, b\nc"` → `Example == "a, b\nc"`.
  - Dòng tiêu đề `STT\tWord\tNghĩa…` (ô thứ 2 là "word" hoặc "từ", không phân biệt hoa thường) → bị bỏ.
  - BOM `\uFEFF` ở đầu, `\r\n`, dòng trống ở giữa và cuối → không thành từ và không báo lỗi.
  - Dòng thiếu Nghĩa → `RowError{Row: 3, Message: "Thiếu nghĩa."}` (Row tính theo dòng trong bảng, bắt đầu từ 1), và
    dòng đó không thành `Word`.
  - Thiếu Từ → `"Thiếu từ."`.
  - Ô dài 501 ký tự (đếm rune) → `"Ô quá dài (tối đa 500 ký tự)."`.
  - 5001 dòng → đúng một `RowError{Row: 5001, Message: "Quá 5000 dòng."}`, chỉ trả 5000 `Word` đầu.
  - Mọi ô đều được `strings.TrimSpace`.
- [ ] **Step 2:** `cd apps/api && go test ./internal/vocab -run TestParseTable -v` → FAIL (chưa có `ParseTable`).
- [ ] **Step 3: Viết `ParseTable`.**
  - Dùng `encoding/csv` với `LazyQuotes = true` và `FieldsPerRecord = -1`.
  - Phân cách là `'\t'` nếu dòng đầu có tab, không thì `','`.
  - Lỗi đọc CSV (ngoặc kép hỏng) thì trả một `RowError` mang số dòng của `csv.ParseError.StartLine`, message
    `"Dòng bị hỏng định dạng."`.
- [ ] **Step 4:** chạy lại → PASS.
- [ ] **Step 5:** commit `feat(api): parse pasted vocabulary tables`.

### Task 2: Migration và API kho từ của cô

**Files:**

- Create: `apps/api/db/migrations/00013_class_vocab.sql` (đúng SQL ở spec mục 4, đủ 3 bảng lớp; Down xoá theo thứ tự
  ngược và `DROP COLUMN`), `apps/api/internal/vocab/manage.go`, `apps/api/internal/app/class_test.go`.
- Modify: `apps/api/db/queries/vocab.sql`, `apps/api/internal/app/app.go`, `docs/openapi.yaml`.

**Interfaces:**

- Consumes: `ParseTable`, `Word`, `RowError` (Task 1).
- Produces:
  - `type DeckSummary struct{ ID int64; Title string; Public bool; WordCount int; ClassCount int }` (json snake_case);
  - `var ErrNotFound`, `ErrInUse`;
  - service: `(s *Service) ListDecks(ctx) ([]DeckSummary, error)`;
  - service: `CreateDeck(ctx, title string, words []Word) (int64, error)`. Slug là `fmt.Sprintf("deck-%d",
time.Now().UnixNano())`, `public = false`, position bắt đầu từ 1;
  - service: `AppendWords(ctx, setID int64, words []Word) (int, error)`. Nối sau `max(position)` và trả số từ sau khi
    nối;
  - service: `DeleteDeck(ctx, id int64) error`;
  - service: `WordsOf(ctx, setID int64) ([]Word, error)`, dùng ở Task 8;
  - handlers: `ManageList`, `Parse`, `CreateDeck`, `AppendWords`, `DeleteDeck`;
  - OpenAPI: `DeckSummary`, `VocabWordInput {word, meaning, ipa, part_of_speech, family, example}`, `ParseInput {text}`,
    `ParseResult {words: VocabWordInput[], errors: RowError[]}`, `DeckInput {title, words}`, `WordsInput {words}`.
    `VocabWord` thêm `family` (required).
- Queries:
  - `ListVocabSets`, `ListVocabWords` chỉ lấy `public = true` (`ListVocabWords` JOIN `vocab_sets`);
  - mới: `ListDecks`, `CreateDeck`, `MaxWordPosition`, `ListDeckWords`, `DeleteDeck`, `CountClassesUsingDeck`.
  - `CreateVocabWord` thêm `family`.

- [ ] **Step 1: Viết test tích hợp `TestVocabDecks`** trong `class_test.go`:
  - parse `"STT\tTừ\tNghĩa\n1\tlocal\tđịa phương\n2\tcase\t"` → 1 từ và `errors[0].row == 3`;
  - POST `/v1/manage/vocab-sets` `{title:"[Dữ liệu mẫu] 1200 từ", words:[2 từ]}` → 201 `{id}`;
  - GET `/v1/manage/vocab-sets` có kho đó, `word_count == 2`, `public == false`;
  - GET `/v1/vocab-sets` (công khai) **không** có kho đó;
  - POST `…/{id}/words` 1 từ → 200 `{word_count: 3}`;
  - DELETE → 204, và GET danh sách không còn kho đó;
  - học sinh gọi `/v1/manage/vocab-sets` → 403;
  - `title` rỗng hoặc `words` rỗng → 422.

  Trường hợp xoá kho đang được lớp dùng thì trả 409: test này nằm ở Task 5.

- [ ] **Step 2:** `make migrate` rồi `cd apps/api && go test ./internal/app -run TestVocabDecks -v` → FAIL.
- [ ] **Step 3:** Viết migration và queries, chạy `make sqlc`.
  - Viết service và handler trong `manage.go`.
  - Gắn vào nhóm `staff`: `GET/POST /v1/manage/vocab-sets`, `POST /v1/manage/vocab-sets/parse`,
    `POST /v1/manage/vocab-sets/{id}/words`, `DELETE /v1/manage/vocab-sets/{id}`.
  - `Parse` nhận `ParseInput`. Body tối đa 1 MiB (`httpx.Decode`), đủ cho 1200 dòng.
  - `CreateDeck` / `AppendWords` kiểm lại mỗi từ có `word` và `meaning`, ô không quá `MaxCell`, tổng không quá
    `MaxRows`. Sai thì trả 422.
  - Cập nhật `openapi.yaml`, chạy `make api-client`.
- [ ] **Step 4:** chạy test → PASS. Chạy `go test ./...` (gồm `openapi_test`) → PASS. Chạy
      `make migrate-down && make migrate` → không lỗi.
- [ ] **Step 5:** commit `feat(api): teacher word banks hidden from the public vocab page`.

### Task 3: Trang `/quan-tri/tu-vung`

**Files:**

- Create: `apps/web/app/quan-tri/tu-vung/page.tsx`, `apps/web/app/quan-tri/tu-vung/DeckImport.tsx`.
- Modify: `apps/web/app/quan-tri/AdminShell.tsx` (NAV thêm `{href:'/quan-tri/tu-vung', label:'Kho từ vựng', icon:'book'}`
  và `{href:'/quan-tri/lop', label:'Lớp học', icon:'list'}`, dùng icon có sẵn trong `components/Icon.tsx`).

**Interfaces:**

- Consumes: các route ở Task 2 qua `browserApi`, kiểu từ `Schemas`.

- [ ] **Step 1: Viết trang danh sách kho** (client component, `browserApi`). Mỗi dòng: tên, số từ, số lớp dùng, nút
      "Nhập thêm từ" và nút "Xoá". Nút Xoá bị khoá khi `class_count > 0`, có tooltip "Kho đang được lớp dùng".
- [ ] **Step 2: Viết `DeckImport`.**
  - Ô tên kho (chỉ khi tạo mới), ô `<textarea>` để dán, và `<input type="file" accept=".csv,text/csv">`. File được đọc
    bằng `file.text()` rồi đưa vào textarea.
  - Dòng hướng dẫn cột: **STT · Từ · Nghĩa · Họ của từ · Từ loại · Phiên âm · Ví dụ**.
  - Nút "Xem trước" gọi `parse`, hiện bảng (STT theo thứ tự, Từ, Nghĩa, Từ loại, Phiên âm) và danh sách lỗi
    "Dòng N: …".
  - Nút "Lưu kho (N từ)" chỉ bật khi có ít nhất 1 từ. Còn lỗi thì vẫn lưu được, nhưng phải tick ô "Bỏ qua các dòng
    lỗi".
- [ ] **Step 3:** `pnpm --filter web typecheck && pnpm --filter web lint` → PASS.
- [ ] **Step 4: Chạy thật.** Đăng nhập cô, dán 3 dòng copy từ một bảng tính, xem trước, lưu. Mở `/tu-vung` thì không
      thấy kho này. Chụp màn hình ở 390 và 1440px (`pnpm --filter web screenshot`).
- [ ] **Step 5:** commit `feat(web): word bank import page`.

### Task 4: Script chuyển `từ vựng.pdf`

**Files:** Create `apps/ocr-worker/worker/vocab_pdf.py`, `apps/ocr-worker/scripts/vocab_pdf.py`,
`apps/ocr-worker/tests/test_vocab_pdf.py`.

**Interfaces:**

- Consumes:
  - `worker.pages.render_pages(data, name, dpi)`, `pages.fit(img)`, `pages.jpeg(img)`;
  - `llm.Client(...).call(kind, parts, schema)`, `llm.image_part(jpeg)`, `llm.strict(schema)`;
  - `scripts.accuracy.local_client(cache, max_calls)`.
- Produces:
  - `PAGE_SCHEMA`: `{"rows":[{"stt":int,"word":str,"meaning":str,"family":str,"part_of_speech":str,"ipa":str,"example":str}]}`;
  - `read_page(client, jpeg) -> list[dict]`, với `kind = "vocab_page"`;
  - `merge(pages: list[list[dict]]) -> tuple[list[dict], list[str]]`: sắp theo `stt`, gộp trùng (giữ bản có nhiều ô
    không rỗng hơn), và trả cảnh báo `"Thiếu STT 57"` hoặc `"Trùng STT 12"`;
  - `write_csv(rows, path)`: UTF-8 có BOM, dòng tiêu đề `STT,Từ,Nghĩa,Họ của từ,Từ loại,Phiên âm,Ví dụ`.
- CLI: `python -m scripts.vocab_pdf <pdf> --out <csv> [--cache DIR] [--max-calls N] [--pages 3-5]`.

- [ ] **Step 1: Viết test** cho `merge` và `write_csv`, có `read_page` dùng client giả giống `tests/test_reader.py`:
  - STT 1, 2, 4 → cảnh báo `["Thiếu STT 3"]`;
  - STT 5 xuất hiện ở hai trang → giữ một bản;
  - file CSV mở lại bằng `csv` đọc được `"chính phủ"` nguyên dấu, và 3 byte đầu là `b"\xef\xbb\xbf"`.
- [ ] **Step 2:** `make test-worker` → FAIL.
- [ ] **Step 3: Viết code.** Prompt (tiếng Anh) yêu cầu:
  - chép **đúng** chữ trên trang, giữ dấu tiếng Việt và ký hiệu IPA;
  - tách "n. /ˈɡʌvənmənt/" thành `part_of_speech` và `ipa`;
  - bỏ dòng tiêu đề và số trang;
  - không tự dịch hay bịa thêm.

  Trang 1–2 là bìa và mục lục, nên mặc định bắt đầu từ trang 3 (`--pages`).

- [ ] **Step 4:** `make test-worker` → PASS. Commit `feat(worker): one-off vocabulary PDF to CSV script`.
- [ ] **Step 5: ⛔ DỪNG, hỏi người dùng.**
  - Chạy thử **2 trang** với `--max-calls 2`, ghi số token trong log và chi phí thực của 2 trang.
  - Nhân lên cho 60 trang, rồi báo người dùng con số ước tính và hỏi "Chạy cả 60 trang với chi phí khoảng X USD?".
  - Chỉ chạy tiếp khi được đồng ý.
- [ ] **Step 6: Chạy toàn bộ.**
  - `docker compose cp` PDF vào `ocr-worker:/tmp/tuvung.pdf`.
  - `docker compose exec ocr-worker python -m scripts.vocab_pdf /tmp/tuvung.pdf --out /tmp/tuvung.csv --cache /tmp/vcache`.
  - `docker compose cp` CSV ra thư mục scratchpad, ngoài repo.
  - Báo số dòng, các cảnh báo thiếu hoặc trùng STT, và 5 dòng ngẫu nhiên để người dùng soát.
  - Không commit file CSV.

---

## L2 — Lớp và học sinh

### Task 5: API lớp và thành viên

**Files:**

- Create: `apps/api/db/queries/classes.sql`, `apps/api/internal/class/types.go`, `apps/api/internal/class/service.go`,
  `apps/api/internal/class/handler.go`.
- Modify: `apps/api/internal/app/app.go` (thêm `Classes *class.Service` vào `App`), `class_test.go`,
  `docs/openapi.yaml`.

**Interfaces:**

- Produces (json snake_case):
  - `Class{ID, Name, VocabSetID, VocabSetTitle, BatchSize, Progress, WordCount, MemberCount}`;
  - `Member{ID, Name, Email}`;
  - `Session{ID, From, To, Kind, EndedAt}`;
  - `Detail{Class; Members []Member; Sessions []Session}`;
  - `Input{Name string; VocabSetID int64; BatchSize int}`. `BatchSize = 0` nghĩa là 20;
  - `Update{Name string; VocabSetID int64; BatchSize int; Progress int}`;
  - errors: `ErrNotFound`, `ErrNotStudent`, `ErrNoDeck`, `ErrProgressRange`;
  - service: `List`, `Create(ctx, Input) (Class, error)`, `Get(ctx, id) (Detail, error)`,
    `Update(ctx, id, Update) (Class, error)`, `Delete`, `AddMember(ctx, classID, userID)`,
    `RemoveMember(ctx, classID, userID)`, `SearchStudents(ctx, q string) ([]Member, error)`;
  - OpenAPI: `ClassSummary`, `ClassDetail`, `ClassInput`, `ClassUpdate`, `ClassMember`, `ClassSession`.
- Routes (staff):
  - `GET /v1/manage/students?q=`: `ILIKE` tên hoặc email, `role='student'`, `LIMIT 20`. `q` rỗng thì trả 20 người
    đăng ký mới nhất;
  - `GET/POST /v1/manage/classes`;
  - `GET/PUT/DELETE /v1/manage/classes/{id}`;
  - `PUT/DELETE /v1/manage/classes/{id}/members/{uid}`.

- [ ] **Step 1: Viết test `TestClasses`:**
  - tạo kho 45 từ, tạo lớp `{name:"[Dữ liệu mẫu] T2-T4-T6 18h", vocab_set_id}` → `batch_size 20`, `progress 0`,
    `word_count 45`;
  - `name` rỗng, `batch_size 201` hoặc `vocab_set_id` không tồn tại → 422;
  - thêm học sinh đã đăng ký → `member_count 1`, thêm lại → vẫn 1;
  - thêm tài khoản cô → 422 (`ErrNotStudent`);
  - `GET students?q=<một phần email>` → có học sinh, không có cô;
  - PUT `progress 46` → 422;
  - tạo kho thứ hai 10 từ, PUT lớp với `progress 30` và đổi sang kho thứ hai → 422;
  - xoá kho đang được lớp dùng → 409;
  - DELETE member → `member_count 0`;
  - DELETE lớp → 204 và GET → 404.
- [ ] **Step 2:** chạy `go test ./internal/app -run TestClasses -v` → FAIL.
- [ ] **Step 3: Viết queries, `make sqlc`, service, handler, route, openapi, `make api-client`.**
  - Cập nhật `vocab.DeleteDeck`: nếu `CountClassesUsingDeck > 0` thì trả `ErrInUse` và handler trả 409. Đây là kiểm ở
    tầng ứng dụng. FK `RESTRICT` vẫn là lớp chặn cuối.
- [ ] **Step 4:** chạy test → PASS. `go test ./...` → PASS.
- [ ] **Step 5:** commit `feat(api): classes and their students`.

### Task 6: Trang `/quan-tri/lop` và `/quan-tri/lop/[id]`

**Files:** Create `apps/web/app/quan-tri/lop/page.tsx`, `apps/web/app/quan-tri/lop/[id]/page.tsx`,
`apps/web/app/quan-tri/lop/[id]/ClassDetail.tsx`.

**Interfaces:** Consumes các route ở Task 5. Trang `[id]` theo mẫu `params` trong `<Suspense>` của
`apps/web/CLAUDE.md`.

- [ ] **Step 1: Trang danh sách lớp.** Mỗi lớp là một thẻ: tên, kho từ, "Đã học tới từ N / tổng", sĩ số. Form "Tạo
      lớp" gồm tên, chọn kho (từ `/v1/manage/vocab-sets`) và số từ mỗi buổi (mặc định 20).
- [ ] **Step 2: Trang chi tiết lớp.**
  - Đầu trang: tên và mốc, nút "Sửa lớp" (tên, kho, số từ mỗi buổi).
  - Khu "Học sinh": ô tìm có debounce 300 ms gọi `students?q=`, mỗi kết quả có nút "Thêm". Danh sách thành viên, mỗi
    người có nút "Bỏ khỏi lớp".
  - Nút kiểm tra và lịch sử buổi làm ở Task 9.
- [ ] **Step 3:** typecheck và lint → PASS. Chạy thật: tạo lớp, thêm và bỏ học sinh mẫu, chụp 390 và 1440px.
- [ ] **Step 4:** tick L2 trong `docs/progress.md`. Commit `feat(web): class pages for the teacher`.

---

## L3 — Kiểm tra trên lớp

### Task 7: API kết thúc buổi

**Files:** Modify `apps/api/db/queries/classes.sql`, `apps/api/internal/class/{service,handler,types}.go`,
`class_test.go`, `docs/openapi.yaml`.

**Interfaces:**

- Produces:
  - `SessionInput{From int; To int; Kind string}`;
  - `(s *Service) EndSession(ctx, classID, userID int64, in SessionInput) (Class, error)`;
  - `ErrBadRange`, ánh xạ sang 422;
  - route `POST /v1/manage/classes/{id}/sessions` → 201 `ClassSummary` (mốc mới);
  - OpenAPI `SessionInput`.
- Trong một transaction: khoá lớp bằng `SELECT … FOR UPDATE`, kiểm tra `1 ≤ from ≤ to ≤ word_count` và
  `kind ∈ {normal, makeup}`, chèn `class_sessions`. Nếu `kind = normal` thì
  `UPDATE classes SET progress = GREATEST(progress, to)`.

- [ ] **Step 1: Viết test `TestClassSessions`** (kho 45 từ, batch 20):
  - normal 1–20 → `progress 20`;
  - normal 1–20 lần nữa (bấm hai lần) → vẫn 20;
  - normal 21–40 → 40;
  - makeup 1–20 → vẫn 40;
  - normal 41–45 → 45;
  - normal 41–46 → 422;
  - `from 0` hoặc `to < from` → 422;
  - `kind "x"` → 422;
  - PUT lớp `progress 20` (sửa mốc) → 20;
  - `GET …/classes/{id}` → `sessions` có 5 dòng, mới nhất trước, gồm 4 buổi thường và 1 buổi học bù;
  - học sinh gọi → 403.
- [ ] **Step 2:** chạy test → FAIL.
- [ ] **Step 3:** viết code, openapi, `make api-client`.
- [ ] **Step 4:** chạy test → PASS. `go test ./...` → PASS.
- [ ] **Step 5:** commit `feat(api): end a class check and move its progress`.

### Task 8: API lớp của tôi và quyền xem lớp

**Files:** Modify `classes.sql`, `internal/class/*`, `internal/app/app.go`, `class_test.go`, `openapi.yaml`.

**Interfaces:**

- Consumes: `vocab.Service.WordsOf` (Task 2).
- Produces:
  - `(s *Service) Mine(ctx, userID int64, today time.Time) ([]Class, error)`. Trước L5 chỉ lấy lớp là thành viên. Task 11
    thêm lớp học ghép của ngày `today`;
  - `(s *Service) View(ctx, classID int64, p principal.Principal, today time.Time) (View, error)`, với
    `View{ID, Name, BatchSize, Progress, Words []vocab.Word}`.
  - Staff xem được mọi lớp. Thành viên xem lớp của mình. Trước L5, người khác nhận `ErrNotFound`.
  - Routes (signedIn): `GET /v1/me/classes`, `GET /v1/classes/{id}`. `today` là
    `time.Now().In(ICT)` cắt về ngày.
  - OpenAPI `ClassView`. `GET /v1/me/classes` trả `ClassSummary[]`.

- [ ] **Step 1: Viết test `TestClassAccess`:**
  - học sinh A là thành viên → `/v1/me/classes` có lớp, `/v1/classes/{id}` trả 45 từ đúng thứ tự, có `family`;
  - học sinh B → `/v1/me/classes` rỗng, `/v1/classes/{id}` trả **404**;
  - cô → 200;
  - chưa đăng nhập → 401;
  - bỏ A khỏi lớp → A nhận 404.
- [ ] **Step 2:** chạy test → FAIL. Viết code, openapi, `make api-client`. Chạy test → PASS. `go test ./...` → PASS.
- [ ] **Step 3:** commit `feat(api): students see their classes`.

### Task 9: Màn hình kiểm tra và phần buổi học ở trang lớp

**Files:**

- Create: `apps/web/lib/ranges.ts`, `apps/web/lib/ranges.check.ts`,
  `apps/web/app/quan-tri/lop/[id]/kiem-tra/page.tsx`, `apps/web/app/quan-tri/lop/[id]/kiem-tra/CheckRunner.tsx`,
  `apps/web/app/quan-tri/lop/[id]/kiem-tra/deck.ts`, `apps/web/app/quan-tri/lop/[id]/kiem-tra/deck.check.ts`.
- Modify: `apps/web/app/quan-tri/lop/[id]/ClassDetail.tsx`, `Makefile` (`test-web` thêm hai file check).

**Interfaces:**

- `lib/ranges.ts`:
  - `export type Range = { from: number; to: number }`;
  - `export function ranges(total: number, size: number): Range[]`;
  - `export function nextRange(progress: number, size: number, total: number): Range | null`, trả `null` khi
    `progress >= total`.
- `deck.ts`:
  - `export type Deck = { from: number; to: number; step: number; reversed: boolean }`;
  - `position(d)`: số thứ tự của từ đang hiện;
  - `move(d, delta)`: kẹp `step` trong `[0, len-1]`;
  - `reset(d)`: `step = 0`;
  - `reverse(d)`: đảo `reversed` và đặt `step = 0`.
- Màn hình kiểm tra gọi `GET /v1/classes/{id}` (Task 8) để lấy từ.

- [ ] **Step 1: Viết `ranges.check.ts`:**
  - `ranges(45,20)` → `[{1,20},{21,40},{41,45}]`;
  - `ranges(0,20)` → `[]`;
  - `nextRange(40,20,45)` → `{41,45}`;
  - `nextRange(45,20,45)` → `null`;
  - `nextRange(0,30,1200)` → `{1,30}`.
- [ ] **Step 2: Viết `deck.check.ts`:**
  - deck `{from:21,to:40}`: bắt đầu ở 21, `move(+1)` → 22, `move` vượt cuối thì dừng ở 40;
  - `reset` → 21;
  - `reverse` → 40, `move(+1)` → 39, `reset` khi đang đọc ngược → 40.
- [ ] **Step 3:** chạy `node --no-warnings apps/web/lib/ranges.check.ts` → FAIL. Viết code hai file, chạy lại cả hai
      file check → PASS.
- [ ] **Step 4: Viết `CheckRunner`.**
  - Đọc `from`, `to`, `kind` trên URL (`useSearchParams`, có `<Suspense>` bọc ngoài).
  - Toàn màn hình, chữ chính cỡ `text-[56px]` trở lên trên desktop.
  - Nút ← →, Lật, Đổi chiều (Anh→Việt / Việt→Anh), Reset, Đọc ngược. Phím tắt ← →, Space để lật, R để Reset.
  - Dòng trạng thái "Thẻ 5/20 · từ số 25 · Buổi thường" hoặc "Học bù".
  - Ô "Số từ" chỉ có ở buổi thường và trước khi bấm thẻ đầu tiên, đổi thì tính lại `to`.
  - Nút "Kết thúc buổi" bị khoá trong lúc gửi. Gửi xong thì về `/quan-tri/lop/{id}`.
  - Mặt sau thẻ: nghĩa (hoặc từ), phiên âm, từ loại, họ của từ, ví dụ.
- [ ] **Step 5: Sửa `ClassDetail`.**
  - Nút lớn "Kiểm tra buổi này (từ A → B)" dùng `nextRange`. Khi `null` thì hiện "Lớp đã học hết kho từ".
  - Nút "Sửa mốc" mở ô số và gọi PUT.
  - Bảng lịch sử: ngày giờ, đoạn từ, loại buổi, nút "Mở lại (học bù)" dẫn tới `kiem-tra?from&to&kind=makeup`.
  - Ô "Học bù đoạn khác": từ … đến ….
- [ ] **Step 6:** `make test-web` → PASS.
  - Chạy thật: kiểm 1–20 rồi kết thúc, trang lớp hiện "21 → 40".
  - Học bù 1–20 thì mốc vẫn 20. Sửa mốc về 0 rồi trả lại 20.
  - Thử phím tắt. Chụp 390 và 1440px.
- [ ] **Step 7:** tick L3. Commit `feat(web): in-class vocabulary check screen`.

---

## L4 — Học sinh

### Task 10: Trang `/lop-cua-toi`

**Files:**

- Create: `apps/web/app/(site)/lop-cua-toi/page.tsx`, `apps/web/app/(site)/lop-cua-toi/MyClasses.tsx`,
  `apps/web/app/(site)/lop-cua-toi/[id]/page.tsx`, `apps/web/app/(site)/lop-cua-toi/[id]/ClassStudy.tsx`.
- Modify: `apps/web/components/Header.tsx`, `apps/web/app/(site)/tu-vung/VocabTrainer.tsx`.

**Interfaces:**

- Consumes: `ranges`, `nextRange` (`lib/ranges.ts`), `VocabTrainer`.
- `ClassStudy` dựng `VocabSet` cho đoạn đã chọn:
  `{id: classId, slug: \`${from}-${to}\`, title: \`Từ ${from}–${to}\`, icon: 'book', is_sample: false, words}`.

- [ ] **Step 1: Sửa `VocabTrainer`.** Chỉ hiện dải chọn bộ khi `sets.length > 1`. Mặt sau thẻ hiện "Họ của từ" khi
      `family` không rỗng. Mở `/tu-vung`, kiểm thấy không đổi gì với các bộ công khai.
- [ ] **Step 2: Viết `MyClasses`.** Mỗi lớp là một thẻ ghi tên và "Lớp đã học tới từ N". Chưa đăng nhập thì có nút
      đăng nhập (`?next=/lop-cua-toi`). Chưa có lớp thì hiện "Cô chưa thêm bạn vào lớp nào".
- [ ] **Step 3: Viết `ClassStudy`.**
  - Hàng nút đoạn theo `ranges(words.length, batch_size)`, cộng nút "Xem hết".
  - Đoạn `to <= progress` thì mờ. Đoạn `nextRange` có nhãn "Sắp kiểm tra" và được mở mặc định.
  - Đoạn đang chọn lưu trên URL `?doan=21-40`.
  - Lỗi 404 thì hiện "Không tìm thấy lớp".
- [ ] **Step 4:** Header có link "Lớp của tôi" khi đã đăng nhập, đặt cạnh tên người dùng, dùng chung kiểu link với
      "Quản trị".
- [ ] **Step 5:** `make test-web`, `pnpm --filter web lint` → PASS.
  - Chạy thật bằng tài khoản `[Dữ liệu mẫu] Học viên thử`: thấy lớp, đoạn "Sắp kiểm tra", lật thẻ, đánh dấu đã thuộc.
  - Tài khoản ngoài lớp mở link lớp thì thấy "Không tìm thấy lớp". Chụp 390 và 1440px.
- [ ] **Step 6:** tick L4. Commit `feat(web): my classes page for students`.

---

## L5 — Xin học ghép / chuyển lớp (làm sau cùng)

### Task 11: API yêu cầu

**Files:** Create `apps/api/db/migrations/00014_class_requests.sql` (SQL ở spec mục 4). Modify `classes.sql`,
`internal/class/*`, `app.go`, `class_test.go`, `openapi.yaml`.

**Interfaces:**

- Produces:
  - `Request{ID, UserID, UserName, FromClassID *int64, FromClassName, ToClassID, ToClassName, Kind, VisitDate *string
(YYYY-MM-DD), Message, Status, Reply, CreatedAt, DecidedAt *time.Time}`;
  - `RequestInput{ToClassID, FromClassID *int64, Kind, VisitDate *string, Message}`, với `Message` tối đa 1000 ký tự;
  - `ErrDuplicatePending` → 409, `ErrAlreadyDecided` → 409;
  - service: `Directory`, `CreateRequest(ctx, userID, in, today)`, `MyRequests`, `ListRequests(ctx, status)`,
    `Decide(ctx, id, approve bool, reply string)`;
  - `Mine` / `View` nhận thêm lớp có yêu cầu `visit` đã duyệt và `visit_date = today`.
- Routes:
  - signedIn: `GET /v1/class-directory` (chỉ `id`, `name`), `GET/POST /v1/me/class-requests`;
  - staff: `GET /v1/manage/class-requests?status=`, `POST /v1/manage/class-requests/{id}/approve`,
    `POST /v1/manage/class-requests/{id}/reject` (body `{reply}`).
- Quy tắc:
  - `from_class_id`, nếu có, phải là lớp học sinh đang học;
  - `to_class_id` khác `from_class_id`;
  - `visit_date` không được trước `today`;
  - mỗi cặp (học sinh, lớp đích) chỉ có một yêu cầu `pending`;
  - duyệt `transfer` thì trong một transaction: thêm vào lớp đích, xoá khỏi `from_class_id` nếu có.
- `View` / `Mine` nhận `today` làm tham số, nên test truyền ngày cố định mà không phải sửa đồng hồ hệ thống.

- [ ] **Step 1: Viết test `TestClassRequests`:**
  - `visit` cho ngày hôm qua → 422;
  - không có `visit_date` → 422;
  - `visit` hôm nay → 201, gửi lại → 409;
  - cô duyệt → học sinh thấy lớp đích trong `/v1/me/classes` và `/v1/classes/{to}` trả 200;
  - gọi service `View` với `today` là ngày mai → `ErrNotFound`;
  - `transfer` từ lớp A sang lớp B, cô duyệt → học sinh không còn trong A và có trong B;
  - từ chối kèm reply → `status rejected`, `reply` đúng;
  - duyệt lại yêu cầu đã quyết → 409;
  - học sinh gọi route `manage` → 403.
- [ ] **Step 2:** chạy test → FAIL. Viết code, `make sqlc`, openapi, `make api-client`. Chạy test → PASS.
      `go test ./...` → PASS. `make migrate-down && make migrate` → không lỗi.
- [ ] **Step 3:** commit `feat(api): requests to visit or move to another class`.

### Task 12: Giao diện yêu cầu

**Files:**

- Create: `apps/web/app/quan-tri/yeu-cau/page.tsx`, `apps/web/app/(site)/lop-cua-toi/ClassRequests.tsx`.
- Modify: `AdminShell.tsx` (NAV "Yêu cầu của học sinh", có số yêu cầu đang chờ), `MyClasses.tsx`.

- [ ] **Step 1: Phía học sinh.** Ở `/lop-cua-toi` thêm nút "Xin học ghép / chuyển lớp", mở form gồm:
  - lớp đang học (khi có từ 2 lớp trở lên);
  - lớp muốn vào (lấy từ `class-directory`);
  - loại: "Học ghép 1 buổi" (kèm `<input type="date">` có `min` là hôm nay) hoặc "Chuyển hẳn";
  - lời nhắn.

  Bên dưới là danh sách yêu cầu của tôi, có trạng thái (Đang chờ / Đã duyệt / Bị từ chối) và lời đáp của cô.

- [ ] **Step 2: Phía cô.** Trang `/quan-tri/yeu-cau` có hai tab "Đang chờ" và "Đã xử lý". Mỗi yêu cầu ghi tên học
      sinh, từ lớp nào sang lớp nào, loại, ngày, lời nhắn, ô trả lời, và hai nút Duyệt / Từ chối.
- [ ] **Step 3:** `make test-web` và lint → PASS.
  - Chạy thật: học sinh xin học ghép hôm nay, cô duyệt, học sinh thấy lớp kia.
  - Học sinh xin chuyển lớp, cô duyệt thì học sinh đổi lớp. Chụp 390 và 1440px.
- [ ] **Step 4:** tick L5. Commit `feat(web): class visit and transfer requests`.

---

### Task 13: Kiểm tra toàn nhánh

- [ ] **Step 1:** `make test`, `make lint`, `pnpm format:check`, `pnpm --filter web build` → tất cả qua. Test tích hợp
      phải **chạy thật**, không bị bỏ qua: kiểm `TEST_DATABASE_URL` bằng `go test ./internal/app -run 'TestClass|TestVocabDecks' -v`.
- [ ] **Step 2:** cho subagent `code-reviewer` review toàn nhánh từ `b03d6d8`, sửa các lỗi Critical và Important.
- [ ] **Step 3:** ghi kết quả chạy thật vào `docs/progress.md`, ghi rõ phần nào chỉ kiểm bằng test. Commit
      `docs: record the class vocabulary rollout`.
