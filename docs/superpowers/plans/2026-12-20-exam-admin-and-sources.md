# Quản lý đề, trộn câu và nhập đề tự soạn — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cô có trang Quản lý đề riêng với nút Tạo đề mới, ghép được đề từ nhóm câu của các đề đã có, và nhập được đề tự
soạn (PDF/ảnh) để AI tách thành bản nháp như đề ETS.

**Architecture:** A và B chỉ sửa web: form tạo đề chuyển sang `/quan-tri/de/...`, việc trộn câu chép nhóm câu từ
`GET /v1/manage/exams/{id}` vào form rồi lưu bằng API sẵn có. C2 thêm loại nhập `custom`: một đề tự soạn là "Test 1",
worker dùng lại bản đồ trang, reader, đáp án, AI giải, chỉ thay phần ghép nhóm và bản nháp.

**Tech Stack:** Go chi + pgx + sqlc + goose, Next.js 16 + React 19 + Tailwind v4, Python 3.12 (worker), playwright-core
(đã có) cho kiểm tra trình duyệt. Không thêm thư viện nào.

**Spec:** `docs/superpowers/specs/2026-12-20-exam-admin-and-sources-design.md`

## Global Constraints

- Code, tên biến, comment bằng tiếng Anh. Chữ trên giao diện và tài liệu bằng tiếng Việt.
- Đổi route hoặc schema thì sửa `docs/openapi.yaml` rồi chạy `make api-client`. `httpx.Decode` từ chối trường lạ.
- `GET /v1/exams/{id}` không bao giờ trả `is_correct`, `explanation`, `transcript`.
- Không sửa migration đã commit. Migration mới phải chạy được up → down → up.
- Không đọc hay sửa `.env`. Không `git push`, không deploy, không sửa `legacy-html/`, không xoá dữ liệu trong DB dev.
- Không gọi OpenAI và không bấm nút AI trên trình duyệt nếu người dùng chưa cho phép trong chat.
- Màu lấy từ token (`brand`, `brand-soft`, …), không viết mã hex.
- Chỉ khởi động lại `ocr-worker` khi không có việc nào đang chạy.
- File `*.check.ts` chỉ `import type` từ `@/...`; import code thật bằng đường dẫn tương đối có đuôi `.ts` (node chạy thẳng).
- Mỗi task một commit, Conventional Commits, kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Trang quản trị cần tài khoản giáo viên mà mật khẩu nằm trong `.env`: kiểm tra trình duyệt bằng playwright-core với API
  giả lập (`page.route('**/api/v1/**', …)`, dữ liệu tự viết, ghi `[Dữ liệu mẫu]`), ở 390 và 1440px. Phần chạy thật với
  tài khoản giáo viên là việc của người dùng (Task 7).

## Review Focus

1. Tìm "dap an" hoặc "Đề" phải khớp chữ có "đ/Đ": `normalize` đổi `đ` → `d` (NFD không tách chữ này) — test ở Task 1.
2. Thêm nhóm chép vào một đề ETS đang mang số câu: mọi `number` trong form bị bỏ, lưu không báo "Số câu bị trùng" — test ở Task 3.
3. Nhóm Part 1–2 (đề bài rỗng) chép sang đề khác vẫn giữ `part`, nên server không đòi đề bài — test ở Task 3.
4. Đề tự soạn đánh số nhảy (1, 2, 4) hoặc có câu > 200: chỉ báo thiếu câu 3, và báo "Đề quá 200 câu…" — test ở Task 5.
5. Nhóm không có Part (`part = None`) đi qua các đoạn so sánh `part <= 4` (audio, transcript, AI giải) không gây
   `TypeError` — test ở Task 5 và Task 6.

## Cấu trúc file

| File                                                                                                   | Việc                                                       |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `apps/web/app/quan-tri/list.ts` (mới)                                                                  | `normalize`, `filterExams` (hàm thuần)                     |
| `apps/web/app/quan-tri/ExamList.tsx` (mới), `page.tsx`                                                 | Trang Quản lý đề                                           |
| `apps/web/app/quan-tri/de/form.ts` (mới)                                                               | Kiểu, hằng, `blankExam`, `toInput`, `toPayload`, chép nhóm |
| `apps/web/app/quan-tri/de/{ExamEditor,SectionEditor,QuestionEditor,BulkImport,SourcePicker}.tsx` (mới) | Trang tạo/sửa đề, hộp thoại lấy câu                        |
| `apps/web/app/quan-tri/de/moi/page.tsx`, `de/[id]/page.tsx` (mới)                                      | Hai đường dẫn của form                                     |
| `apps/web/app/quan-tri/admin.check.ts` (mới)                                                           | Test `list.ts` và `de/form.ts`                             |
| `apps/web/components/clip.ts` (mới)                                                                    | `clipOf`: nhóm câu phát đoạn audio nào                     |
| `apps/api/db/migrations/00012_import_custom.sql` (mới)                                                 | Thêm `custom` vào `import_books.kind`                      |
| `apps/ocr-worker/worker/{assemble,draft,pipeline,reader,bookmap,assist}.py`                            | Đường đi của đề tự soạn                                    |

---

### Task 1: Trang Quản lý đề và trang tạo/sửa đề riêng

**Files:**

- Create: `apps/web/app/quan-tri/list.ts`, `apps/web/app/quan-tri/ExamList.tsx`, `apps/web/app/quan-tri/admin.check.ts`,
  `apps/web/app/quan-tri/de/{form.ts,ExamEditor.tsx,SectionEditor.tsx,QuestionEditor.tsx,BulkImport.tsx}`,
  `apps/web/app/quan-tri/de/moi/page.tsx`, `apps/web/app/quan-tri/de/[id]/page.tsx`
- Modify: `apps/web/app/quan-tri/page.tsx`, `apps/web/app/quan-tri/AdminShell.tsx` (`NAV`), `Makefile` (`test-web`)
- Delete: `apps/web/app/quan-tri/ExamAdmin.tsx`

**Interfaces:**

- Produces:

```ts
// list.ts
export type ExamFilter = {
  q: string;
  skill: Schemas['Skill'] | 'all';
  status: 'all' | 'published' | 'draft';
};
export function normalize(s: string): string; // lower case, bỏ dấu, đ → d, gộp khoảng trắng
export function filterExams(exams: ExamSummary[], f: ExamFilter): ExamSummary[]; // giữ thứ tự
// de/form.ts (chuyển nguyên từ ExamAdmin.tsx)
export type ExamInput = Schemas['ExamInput'];
export type SectionInput = Schemas['SectionInput'];
export type QuestionInput = Schemas['QuestionInput'];
export const SKILLS, LEVELS, COVERS;
export function blankQuestion(): QuestionInput;
export function blankExam(): ExamInput;
export function toInput(e: FullExam): ExamInput;
export function toPayload(f: ExamInput): ExamInput;
// de/ExamEditor.tsx
export function ExamEditor({ id }: { id: number | null }): JSX.Element; // null = đề mới
```

- [ ] **Step 1: Test.** `admin.check.ts` (dạng `runner.check.ts`, in `admin.check.ts: ok` khi qua) với 4 đề mẫu:
  - `normalize('  Đề  Số 1 ')` → `'de so 1'`; `normalize('ĐÁP ÁN')` → `'dap an'`;
  - `q: 'de so'` ra đúng các đề có "Đề số"; `skill: 'TOEIC'` chỉ còn đề TOEIC; `status: 'draft'` chỉ còn
    `published: false`; kết hợp cả ba; thứ tự giữ như đầu vào.

  Thêm `node --no-warnings "apps/web/app/quan-tri/admin.check.ts"` vào `test-web`.

- [ ] **Step 2:** `make test-web`. Expected: FAIL, không tìm thấy `list.ts`.
- [ ] **Step 3:** Viết `list.ts` (`String.normalize('NFD')`, bỏ `\p{M}`, thay `đ`). `make test-web`, Expected: PASS.
- [ ] **Step 4: Tách form.** Chuyển hằng, kiểu và bốn hàm thuần sang `de/form.ts` (chỉ `import type`), ba component con
      sang file riêng, phần form sang `ExamEditor`. `ExamEditor` nạp đề khi có `id`; lưu đề mới thành công thì
      `router.replace('/quan-tri/de/' + data.id)`; `id` không tồn tại (404) hiện "Không tìm thấy đề." và link về
      `/quan-tri`. Đầu trang: link "← Quản lý đề", tiêu đề "Tạo đề mới" / "Sửa đề". Bỏ nút "Làm mới form" và cột danh sách.
      Hai `page.tsx` theo mẫu `app/lam-bai/[id]/page.tsx`, có `export const instant = false` như `quan-tri/page.tsx`.
- [ ] **Step 5: Danh sách.** `ExamList` theo mục 2.2 của spec: nút **Tạo đề mới** và **Nhập đề từ file**, ô tìm, hai ô
      chọn lọc (kỹ năng chỉ liệt kê kỹ năng đang có đề), bảng từ `md` và thẻ dưới `md`, nhãn "Đã đăng" / "Nháp" /
      "Đề mẫu", thao tác Sửa (link) · Xem thử · Kết quả · Xóa (bấm hai lần, giữ chữ "Bấm lần nữa để xóa"). Hai câu rỗng đúng
      như spec. `quan-tri/page.tsx` render `ExamList`. Xoá `ExamAdmin.tsx`.
- [ ] **Step 6: Thanh bên.** Mục "Quản lý đề" sáng khi `pathname` là `/quan-tri` hoặc bắt đầu bằng `/quan-tri/de/` hay
      `/quan-tri/ket-qua/` (thêm trường `prefixes?: string[]` vào `NAV`).
- [ ] **Step 7: Trình duyệt** (API giả lập): danh sách 5 đề có tìm/lọc; Tạo đề mới → điền → Lưu → URL thành
      `/quan-tri/de/{id}`; Sửa một đề có nhóm Part 7 (ảnh, `number`) → lưu → body `PUT` còn `image_urls` và `number`; Xóa
      bấm hai lần. 390 và 1440px không tràn ngang, không lỗi console.
- [ ] **Step 8:** `make test-web && make lint`, Expected: exit 0. Commit: `feat(web): give exams their own list page and editor page`

### Task 2: Nhóm câu phát đúng đoạn audio của nó

**Files:**

- Create: `apps/web/components/clip.ts`
- Modify: `apps/web/app/lam-bai/[id]/{ExamRunner,ToeicModePicker,ExamIntro}.tsx`, `apps/web/app/ket-qua/[id]/AttemptReview.tsx`,
  `apps/web/app/lam-bai/[id]/runner.check.ts`

**Interfaces:**

- Produces:

```ts
type ClipSection = {
  audio_url?: string | null;
  audio_start_ms?: number | null;
  audio_end_ms?: number | null;
};
export type Clip = { src: string; start: number; end: number };
/** Nhóm có audio riêng và hai mốc: đoạn của audio riêng. Không thì đoạn của audio chung, khi useExamAudio. */
export function clipOf(
  s: ClipSection,
  examAudio: string | null | undefined,
  useExamAudio: boolean,
): Clip | null;
```

- [ ] **Step 1: Test** trong `runner.check.ts` (import `../../../components/clip.ts`):
  - audio riêng + hai mốc → `{ src: audio riêng, start, end }`, kể cả khi `useExamAudio` false;
  - không audio riêng, có audio chung + hai mốc: `useExamAudio` true → audio chung; false → `null`;
  - thiếu một mốc → `null`; audio riêng không có mốc → `null` (trang phát cả file như cũ).
- [ ] **Step 2:** `make test-web`. Expected: FAIL. Viết `clip.ts`. Chạy lại, Expected: PASS.
- [ ] **Step 3: Dùng `clipOf`.** `ExamRunner`: `clipOf(section, exam.audio_url, isToeic && mode === 'practice')`; thẻ
      `<audio controls>` chỉ hiện khi nhóm có `audio_url` mà `clip` null. `AttemptReview`: `clipOf(s, result.exam_audio_url, true)`, cùng quy tắc với thẻ `<audio>`. `ToeicModePicker`/`ExamIntro` nhận `listening = hasListening(sections) && !!exam.audio_url`.
- [ ] **Step 4: Trình duyệt** (API giả lập): đề Test có audio chung (Ôn luyện Part 3 vẫn có "Nghe lại"; Thi thật vẫn theo
      audio chung) và đề trộn không audio chung, nhóm Part 3 có audio riêng + mốc (Thi thật hiện "Nghe lại", thẻ Thi thật
      ghi "có đồng hồ đếm giờ"); trang kết quả của cả hai có "Nghe lại".
- [ ] **Step 5:** `make test-web && make lint`, Expected: exit 0. Commit: `feat(web): play each group's own audio clip`

### Task 3: Lấy câu từ đề có sẵn

**Files:**

- Create: `apps/web/app/quan-tri/de/SourcePicker.tsx`
- Modify: `apps/web/app/quan-tri/de/{form.ts,ExamEditor.tsx}`, `apps/web/app/quan-tri/admin.check.ts`

**Interfaces:**

- Consumes: `ExamInput`, `SectionInput`, `toInput` (Task 1).
- Produces:

```ts
// de/form.ts
export function groupLabel(s: FullExam['sections'][number], index: number): string;
// "Part 7 · Câu 147–149" | "Part 5 · Câu 101" | "Nhóm 3 · Câu 5" (số = number, không có thì vị trí trong đề)
export function copySections(src: FullExam, sectionIds: number[]): SectionInput[]; // theo thứ tự của đề nguồn
export function withoutNumbers(f: ExamInput): ExamInput; // bỏ number ở mọi câu
// de/SourcePicker.tsx
export function SourcePicker(props: {
  exams: ExamSummary[];
  excludeId: number | null;
  onAdd: (sections: SectionInput[], from: string) => void;
  onClose: () => void;
}): JSX.Element;
```

- [ ] **Step 1: Test** trong `admin.check.ts` với một `FullExam` mẫu (audio chung, nhóm Part 1 đề bài rỗng, Part 3 có mốc,
      Part 7 có ảnh và `number` 147–149):
  - `copySections` giữ `part`, `passage`, `image_urls`, `transcript`, đề bài, lời giải, lựa chọn và `is_correct`;
  - nhóm có mốc mà không có audio riêng nhận `audio_url` = audio chung của đề nguồn, giữ hai mốc; nhóm có audio riêng giữ nó;
  - nhóm Part 1 vẫn `part: 1`, đề bài rỗng;
  - sửa kết quả chép không đổi đề nguồn (so `structuredClone` trước và sau);
  - `withoutNumbers` bỏ `number` ở mọi câu, giữ phần còn lại;
  - `groupLabel` ra đúng ba dạng ở Interfaces.
- [ ] **Step 2:** `make test-web`. Expected: FAIL. Viết ba hàm. Chạy lại, Expected: PASS.
- [ ] **Step 3: Hộp thoại** theo mục 3.1 của spec: `<dialog>` với `showModal()`, toàn màn hình dưới `sm`; chọn đề nguồn
      (mọi đề trừ `excludeId`), nạp `GET /v1/manage/exams/{id}`, mỗi nhóm một ô chọn với `groupLabel` và 80 ký tự đầu của
      bài đọc hoặc câu đầu, nút "Chọn cả Part n", nút **Thêm {k} nhóm vào đề** (tắt khi k = 0). Lỗi tải đề nguồn hiện
      `errorMessage` trong hộp thoại.
- [ ] **Step 4: Nối vào form.** Nút **Lấy câu từ đề có sẵn** cạnh "Thêm nhóm câu". `onAdd`: form = `withoutNumbers` của
      form cũ cộng nhóm mới (bỏ nhóm trống mặc định của đề mới nếu chưa có chữ nào), báo
      "Đã thêm k nhóm (m câu) từ {tên đề}. Đề trộn được đánh số lại từ câu 1."
- [ ] **Step 5: Trình duyệt** (API giả lập hai đề nguồn có `number`): đề mới, lấy Part 5 của đề A rồi Part 3 + Part 7 của đề B,
      lưu: body `POST /v1/exams` không có `number`, nhóm Part 3 có `audio_url` của đề B và hai mốc. 390 và 1440px.
- [ ] **Step 6:** `make test-web && make lint`, Expected: exit 0. Commit: `feat(web): build an exam from groups of existing exams`

### Task 4: Loại nhập `custom` ở DB và API

**Files:**

- Create: `apps/api/db/migrations/00012_import_custom.sql`
- Modify: `apps/api/internal/importer/service.go` (kiểm tra `kind`, chú thích ở `Kind`), `docs/openapi.yaml` (`ImportKind`)
- Test: `apps/api/internal/app/import_test.go`

**Interfaces:**

- Produces: `import_books.kind` nhận `custom`; `Schemas['ImportKind']` = `'book' | 'reading' | 'listening' | 'custom'`.

- [ ] **Step 1: Test** `TestCreateImportCustom`: cô `POST /v1/imports` với `kind: "custom"` và một file PDF → 201, `GET /v1/imports/{id}` trả `kind: "custom"`; `kind: "quiz"` → 422, lỗi khoá `kind` =
      `Loại đề phải là book, reading, listening hoặc custom.`
- [ ] **Step 2:** `go test ./internal/app -run TestCreateImportCustom` (cần `TEST_DATABASE_URL`). Expected: FAIL.
- [ ] **Step 3: Migration.** Up: bỏ CHECK cũ, thêm CHECK có `custom` (tên constraint lấy bằng `\d import_books` trên DB
      dev). Down: `UPDATE import_books SET kind = 'book' WHERE kind = 'custom'` rồi đặt lại CHECK cũ. Thêm `custom` vào
      danh sách trong `service.go` và enum trong openapi; `make api-client`.
- [ ] **Step 4:** Chạy lại Step 2, Expected: PASS. `go test ./...` PASS (setup test chạy `DownTo(0)` rồi up, nên migration
      được kiểm cả hai chiều). `make migrate` trên DB dev thành công.
- [ ] **Step 5:** Commit: `feat(api): accept a teacher's own exam file as an import kind`

### Task 5: Worker ghép nhóm và bản nháp cho đề tự soạn

**Files:**

- Modify: `apps/ocr-worker/worker/assemble.py`, `apps/ocr-worker/worker/draft.py`
- Test: `apps/ocr-worker/tests/test_assemble.py`, `apps/ocr-worker/tests/test_draft.py`

**Interfaces:**

- Produces (Python):
  - `assemble.custom_groups(pages: list[PageRead]) -> list[Group]`: `Group.part` là `None`; mỗi câu một nhóm, trừ các câu
    nằm trong một khối `passage` phủ từ 2 câu trở lên (gộp thành một nhóm `first..last`, có ảnh bài đọc và chữ bài
    đọc); khối `picture` gắn vào nhóm chứa `first` của nó; thứ tự theo số; số đọc hai lần thì giữ lần đầu có lựa chọn
    (như `groups`).
  - `draft.build_draft(..., half="custom")`: như mục 4.2 bước 5–6 của spec.

- [ ] **Step 1: Test** `test_custom_groups_*`: (a) câu 1, 2, 3 không khối → 3 nhóm `part None`; (b) khối passage 4–6 có chữ
      → một nhóm 4–6, `passage` là chữ đó, một ảnh `passage`; (c) khối picture của câu 2 → ảnh `photo` ở nhóm câu 2;
      (d) khối passage chỉ phủ 1 câu → không gộp.
- [ ] **Step 2: Test** `test_custom_draft_*` trong `test_draft.py`: nhóm câu 1, 2, 4 → `exam.skill == "Grammar"`,
      `level == "Cơ bản"`, `minutes == 10`, `visibility == "members"`, `audio_url is None`, tên = tên sách, không có `part`
      trong section, cờ `missing_question` chỉ cho câu 3; 30 câu → `minutes == 30`; có câu 201 → một cờ chung
      `Đề quá 200 câu, cô tách thành hai đề.`; không có cờ ảnh Part 1.
- [ ] **Step 3:** `make test-worker`. Expected: FAIL ở hai nhóm test mới.
- [ ] **Step 4:** Viết `custom_groups` và nhánh `half == "custom"` trong `build_draft` (mọi chỗ `g.part <= 4` /
      `g.part in (...)` phải đúng khi `part` là `None`). Chạy lại, Expected: PASS, test cũ vẫn PASS.
- [ ] **Step 5:** Commit: `feat(worker): group and draft a teacher's own exam`

### Task 6: Worker chạy đề tự soạn từ đầu đến cuối

**Files:**

- Modify: `apps/ocr-worker/worker/{bookmap,reader,pipeline,assist,main}.py`
- Test: `apps/ocr-worker/tests/{test_bookmap,test_reader,test_pipeline,test_assist}.py`

**Interfaces:**

- Consumes: `custom_groups`, `build_draft(half="custom")` (Task 5).
- Produces: `bookmap.settle_custom(files) -> (files, notes)` (mọi file `doc` và mọi trang nội dung nhận `test_no = 1`,
  `notes` rỗng); `reader.read_questions(..., source: str = "toeic")` (`"custom"`: câu mở đầu prompt là
  `This is one page of an English test or exercise.`, phần còn lại giữ nguyên); `pipeline.run(..., half="custom")`.

- [ ] **Step 1: Test.**
  - `test_settle_custom`: hai file, trang có `test_no` None hoặc 3 → tất cả thành 1; `bookmap.tests_of` → `{1}`.
  - `test_read_questions_custom_prompt`: client giả ghi lại prompt; `source="custom"` có câu mở đầu mới, mặc định vẫn có
    `TOEIC`.
  - `test_run_custom` trong `test_pipeline.py` theo mẫu các test `run` sẵn có (client giả, một trang câu hỏi 1–3 và một
    khối passage 2–3, một trang đáp án "1 B, 2 C, 3 A"): bản nháp có 2 nhóm, đáp án đúng, không gọi `transcribe`, không
    lỗi khi `part` là `None`.
  - `test_solve_without_part` trong `test_assist.py`: nhóm `part` None không bài đọc được giải theo lô như Part 5; nhóm có
    bài đọc được giải kèm bài đọc.
- [ ] **Step 2:** `make test-worker`. Expected: FAIL ở bốn test mới.
- [ ] **Step 3:** `settle_custom`; tham số `source` của `read_questions`; trong `pipeline.run` khi `half == "custom"`: bỏ lọc
      theo `HALVES`, `reader` gọi với `source="custom"`, ghép bằng `custom_groups`, bỏ các thông báo thiếu của TOEIC
      (giữ báo thiếu trang đáp án), không chạy phần audio; `assist.run_solve` xếp nhóm `part` None không bài đọc vào lô
      như Part 5; `main.process_book` dùng `settle_custom` khi `book["kind"] == "custom"` (thay cho `settle`).
- [ ] **Step 4:** Chạy lại `make test-worker`, Expected: PASS, test cũ vẫn PASS.
- [ ] **Step 5:** Khởi động lại `ocr-worker` (chỉ khi không có việc đang chạy: `docker compose exec -T postgres psql -U msnhung -d msnhung -c "select count(*) from import_drafts where status in ('reading','ai_running')"` ra 0).
      Commit: `feat(worker): read a teacher's own exam into a draft`

### Task 7: Trang nhập đề từ file, duyệt bản nháp tự soạn, chạy thật và tài liệu

**Files:**

- Modify: `apps/web/app/quan-tri/nhap-de/{page.tsx,ImportUpload.tsx}`, `apps/web/app/quan-tri/nhap-de/[id]/BookOverview.tsx`,
  `apps/web/app/quan-tri/nhap-de/ban-nhap/[id]/DraftReview.tsx`, `apps/web/app/quan-tri/AdminShell.tsx`, `docs/progress.md`

**Interfaces:**

- Consumes: `ImportKind` có `custom` (Task 4).

- [ ] **Step 1: C1, đổi tên.** "Nhập đề ETS" → "Nhập đề từ file" ở thanh bên, tiêu đề trang, link quay lại của
      `BookOverview`, nút ở `ExamList`. Nhãn ba loại: "TOEIC – Reading", "TOEIC – Listening", "TOEIC – Cả sách", và ghi
      chú chung: "Dùng được cho sách TOEIC của NXB khác nếu đánh số câu 1–200 như đề thật."
- [ ] **Step 2: Loại "Đề tự soạn".** Thêm vào `KINDS` với gợi ý "PDF hoặc ảnh đề, thêm trang đáp án nếu có. File Word:
      trong Word chọn Lưu thành PDF rồi tải lên."; ô chọn file nhận `DOCS` (không có audio); gửi `kind: "custom"`.
      `BookOverview`: sách `custom` ghi "Đề" thay cho "Test {n}".
- [ ] **Step 3: Duyệt bản nháp.** `DraftReview` thêm hàng **Kỹ năng** (select `SKILLS` từ `de/form.ts`), **Trình độ**,
      **Thời gian (phút)** (1–300) cạnh ô tên đề, cho mọi bản nháp. Nhóm `part` null hiện "Nhóm câu {first}" khi kỹ năng
      không phải TOEIC (TOEIC giữ "Chưa rõ Part").
- [ ] **Step 4: Trình duyệt** (API giả lập một sách `custom` và bản nháp 3 nhóm không Part): tải lên chọn "Đề tự soạn", body
      `POST /v1/imports` có `kind: "custom"`; trang sách ghi "Đề"; duyệt: đổi Kỹ năng thành Vocabulary và Thời gian 25 →
      body `PUT /v1/import-drafts/{id}` có hai giá trị đó; nhãn "Nhóm câu 1". 390 và 1440px.
- [ ] **Step 5:** `make test`, `make lint`, `pnpm format:check`, `pnpm --filter web build`. Expected: tất cả exit 0.
- [ ] **Step 6: Chạy thật phần học viên** trên dev stack bằng tài khoản `[Dữ liệu mẫu] Học viên thử`: Test 3 vẫn làm như
      trước (Thi thật theo audio chung, Ôn luyện Part 3 có "Nghe lại"), không lỗi console.
- [ ] **Step 7: Việc của người dùng**, ghi rõ trong báo cáo: đăng nhập giáo viên, (1) mở Quản lý đề, tìm, tạo đề mới;
      (2) ghép một đề từ Part 5 của Test 3 và Part 3 của Test 4, đăng, mở bằng tài khoản học viên thử và nghe được nhóm
      Part 3; (3) nếu đồng ý tốn lượt AI: tải một PDF đề tự soạn, duyệt, đăng; (4) nếu có: tải một sách TOEIC NXB khác.
- [ ] **Step 8:** `docs/progress.md` thêm mục "Quản lý đề và nguồn đề" (Q1–Q7, phần nào chạy thật, phần nào giả lập,
      phần nào chờ người dùng). Commit: `feat(web): import a teacher's own exam and edit a draft's skill and time`
