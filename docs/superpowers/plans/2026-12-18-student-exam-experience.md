# Sinh viên làm đề sau khi cô duyệt — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đề đã duyệt đến tay sinh viên với đúng số câu, hiện theo nhóm, không mất bài khi tải lại; cô sửa được đề đã
đăng và xem được bảng điểm.

**Architecture:** Server vẫn là nơi quyết định giờ và điểm. `exam.Update` chuyển từ xoá-tạo-lại sang cập nhật theo `id`
rồi chấm lại bài đã nộp trong cùng transaction. Phần web tách logic thuần (chia màn hình, lưu bài) ra hai file có test,
`ExamRunner` chỉ còn giữ trạng thái.

**Tech Stack:** Go chi + pgx + sqlc + goose, Next.js 16 + React 19 + Tailwind v4, Python 3.12 (worker). Không thêm thư
viện nào.

**Spec:** `docs/superpowers/specs/2026-12-18-student-exam-experience-design.md`

## Global Constraints

- Code, tên biến, comment bằng tiếng Anh. Chữ trên giao diện và tài liệu bằng tiếng Việt.
- Đổi route hoặc schema thì sửa `docs/openapi.yaml` rồi chạy `make api-client`. `httpx.Decode` từ chối trường lạ.
- `GET /v1/exams/{id}` không bao giờ trả `is_correct`, `explanation`, `transcript`.
- Không sửa migration đã commit. Migration mới phải chạy được up → down → up.
- Không đọc hay sửa `.env`. Không `git push`, không deploy, không sửa `legacy-html/`, không xoá dữ liệu trong DB dev.
- Không gọi OpenAI. Không bấm "AI viết lời giải" hay "AI kiểm tra" khi thử trên trình duyệt.
- Màu lấy từ token (`brand`, `brand-soft`, …), không viết mã hex.
- Chỉ khởi động lại `ocr-worker` khi không có việc nào đang chạy.
- Mỗi task một commit, Conventional Commits, kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Cả lớp nộp cùng lúc khi hết giờ: nộp bài không được giữ một kết nối DB rồi chờ thêm kết nối thứ hai (Task 2).
2. Cô lưu đề đúng lúc sinh viên nộp: điểm phải theo đáp án mới nhất, không bị chấm bằng đáp án cũ (Task 2).
3. Cô bấm Lưu hai lần sau khi thêm câu: câu mới không bị xoá rồi tạo lại (Task 2).
4. Máy dùng chung: học viên B hoặc cô mở đề mà học viên A làm dở, không ai thấy thẻ "làm tiếp" của A (Task 5).
5. `localStorage` bị chặn hoặc chứa dữ liệu hỏng: vẫn làm bài được, chỉ là không lưu (Task 5).

## Cấu trúc file

| File                                                                           | Việc                                           |
| ------------------------------------------------------------------------------ | ---------------------------------------------- |
| `apps/api/db/migrations/00011_question_number.sql` (mới)                       | Cột `questions.number`                         |
| `apps/api/internal/exam/{types,service,handler}.go`                            | Số câu, cập nhật theo `id`, chấm lại           |
| `apps/api/internal/attempt/{service,handler}.go`                               | Nộp bài có khoá, bảng điểm, giáo viên xem bài  |
| `apps/api/internal/app/student_test.go` (mới)                                  | Test tích hợp của Task 1–3                     |
| `apps/ocr-worker/worker/draft.py`                                              | Ghi `number` vào câu                           |
| `apps/web/app/lam-bai/[id]/screens.ts` (mới)                                   | Chia đề thành màn hình (hàm thuần)             |
| `apps/web/app/lam-bai/[id]/progress.ts` (mới)                                  | Lưu, đọc, khôi phục bài dở (hàm thuần)         |
| `apps/web/app/lam-bai/[id]/runner.check.ts` (mới)                              | Test hai file trên, chạy trong `make test-web` |
| `apps/web/app/lam-bai/[id]/{ExamIntro,QuestionCard,QuestionPalette}.tsx` (mới) | Tách từ `ExamRunner.tsx`                       |
| `apps/web/app/quan-tri/ket-qua/[id]/{page,ExamResults}.tsx` (mới)              | Bảng điểm                                      |

---

### Task 1: Số câu theo sách (DB, API, worker, form của cô)

**Files:**

- Create: `apps/api/db/migrations/00011_question_number.sql`, `apps/api/internal/app/student_test.go`
- Modify: `apps/api/db/queries/exams.sql` (`CreateQuestion`), `apps/api/internal/exam/types.go`,
  `apps/api/internal/exam/service.go`, `apps/api/internal/attempt/service.go`,
  `apps/api/internal/importer/service.go` (`Publish`), `docs/openapi.yaml`, `apps/ocr-worker/worker/draft.py:56`, `apps/web/app/quan-tri/ExamAdmin.tsx`,
  `apps/web/app/quan-tri/nhap-de/ban-nhap/[id]/{DraftReview,QuestionEditor}.tsx`
- Test: `apps/api/internal/exam/parse_test.go`, `apps/ocr-worker/tests/{test_draft,test_assist}.py`

**Interfaces:**

- Produces (Go): `exam.QuestionInput.Number *int32` (`json:"number,omitempty"`), `exam.FullQuestion.Number *int32`
  (`json:"number"`), `exam.PublicQuestion.Number int32`, `attempt.ReviewQuestion.Number int32`,
  `func (q FullQuestion) PrintedNumber() int32` (số đã lưu, không có thì `Position`).
- Produces (web): `PublicQuestion.number`, `ReviewQuestion.number` luôn là số.

- [ ] **Step 1: Test Validate.** Thêm `TestValidateNumbers` vào `parse_test.go`, dạng bảng, dùng đề 2 câu hợp lệ:

| Số hai câu | Lỗi mong đợi                                                                     |
| ---------- | -------------------------------------------------------------------------------- |
| nil, nil   | không lỗi                                                                        |
| 101, 102   | không lỗi                                                                        |
| 101, nil   | khoá `sections[0].questions[1]` = `Câu 2: thiếu số câu (các câu khác đã có số).` |
| 101, 101   | khoá `sections[0].questions[1]` = `Số câu 101 bị trùng.`                         |
| 0, 201     | hai khoá, cùng nội dung `Số câu phải từ 1 đến 200.`                              |

- [ ] **Step 2: Test tích hợp.** Tạo `student_test.go` với `TestQuestionNumbers`. Cô tạo đề TOEIC có một nhóm Part 7,
      gửi các câu theo thứ tự số `147, 149, 148`. Kiểm tra: `GET /v1/exams/{id}` trả `number` là `147, 148, 149` (đã
      sắp trong nhóm), `position` là `1, 2, 3`. Đề Grammar không gửi số thì `number` là `1, 2`, và
      `GET /v1/manage/exams/{id}` trả `number: null`. Kết quả sau khi nộp có cùng `number`.
- [ ] **Step 3:** Chạy `cd apps/api && go test ./internal/exam ./internal/app -run 'TestValidateNumbers|TestQuestionNumbers'`
      (cần `TEST_DATABASE_URL` như `make test-api`). Expected: FAIL, không biên dịch được vì chưa có `Number`.
- [ ] **Step 4: Migration.** Up: `ALTER TABLE questions ADD COLUMN number integer CHECK (number BETWEEN 1 AND 200);`
      Down: `ALTER TABLE questions DROP COLUMN number;`. Thêm `number` vào `CreateQuestion`. Chạy `make migrate`,
      `make migrate-down && make migrate`, `make sqlc`. Expected: cả ba lượt đều thành công.
- [ ] **Step 5: Go.** Thêm các trường ở Interfaces. `insertContent` sắp các câu trong một nhóm theo `Number` trước khi
      lưu, chỉ khi có số (không sắp trong `Normalize`, vì khoá lỗi `sections[i].questions[j]` phải khớp thứ tự web gửi).
- [ ] **Step 6:** Sửa `docs/openapi.yaml` theo mục 3 của spec, chạy `make api-client`, rồi chạy lại lệnh ở Step 3.
      Expected: PASS. Chạy thêm `go test ./...`: `TestRoutesMatchOpenAPI` vẫn PASS.
- [ ] **Step 7: Worker, test trước.** Trong `test_draft.py`, câu 101 phải có `question["number"] == 101`. Trong
      `test_assist.py`, `number` còn nguyên sau `run_fix`. Chạy `make test-worker`, Expected: FAIL ở `test_draft`. Thêm
      `"number": q.number` vào dict câu trong `build_draft`. Chạy lại, Expected: PASS.
- [ ] **Step 8: Form của cô.** `toInput` trong `ExamAdmin.tsx` giữ `number`. Cả hai `QuestionEditor` hiện ô **"Số câu"**
      (`type="number"`, 1–200) khi đề có ít nhất một câu mang số (bản nháp: kể cả số nằm trong `sources`), áp dụng cho cả câu mới thêm. `numberOf` trong `DraftReview.tsx`
      ưu tiên `question.number`.
- [ ] **Step 9: Bản nháp cũ.** Thêm `TestPublishFillsNumbers` vào `import_test.go`: bản nháp có câu không mang `number` nhưng
      `sources` (`kind = question`) có `number` 131 và 132 → đề tạo ra mang số 131, 132; câu đã có `number` thì không bị
      ghi đè; `sources` không có `number` nào → đề vẫn tạo được, đánh số theo vị trí. Chạy, Expected: FAIL. Trong `Publish`,
      trước `Validate`, chép `sources[].number` vào câu chưa có số theo `section` và `question`. Chạy lại, Expected: PASS.
- [ ] **Step 10:** `make test-web`, `make lint`. Expected: exit 0. Commit:
      `feat: keep the book's question numbers from import to result`

### Task 2: Sửa đề đã đăng mà không hỏng bài của sinh viên

**Files:**

- Modify: `apps/api/db/queries/{exams,attempts}.sql`, `apps/api/internal/exam/{types,service,handler}.go`,
  `apps/api/internal/attempt/service.go`, `docs/openapi.yaml`, `apps/web/app/quan-tri/ExamAdmin.tsx`,
  `apps/web/app/ket-qua/[id]/AttemptReview.tsx`
- Test: `apps/api/internal/app/student_test.go`

**Interfaces:**

- Consumes: `Number` từ Task 1.
- Produces (Go): `ID *int64` (`json:"id,omitempty"`) trên `SectionInput`, `QuestionInput`, `OptionInput`;
  `exam.ErrStale`; `func (s *Service) GetTx(ctx context.Context, tx pgx.Tx, id int64) (FullExam, error)` (`Get` và
  `GetTx` dùng chung một hàm đọc nhận `*store.Queries`).

- [ ] **Step 1: Test.** Thêm `TestEditPublishedExam`. Đề TOEIC 3 câu (Part 5) có số 101–103. Học viên 1 nộp: câu 101
      đúng, 102 sai (chọn B), 103 bỏ trống, được 1/3. Học viên 2 bắt đầu nhưng chưa nộp. Lấy đề đầy đủ qua
      `/v1/manage/exams/{id}` rồi `PUT` lại kèm `id`, kiểm tra lần lượt:

  1. Chỉ sửa chữ câu 101: mọi `id` của nhóm, câu, lựa chọn không đổi; học viên 1 vẫn 1/3 và `chosen_option_id` còn
     nguyên.
  2. Đổi đáp án đúng câu 102 thành B: học viên 1 thành 2/3, cả ở `/v1/me/attempts` lẫn trang kết quả.
  3. Đổi chỗ câu 101 và 102 (đổi cả `number`): `PUT` trả 200, `id` không đổi, không vướng `UNIQUE (exam_id, position)`.
  4. Thêm câu 104 không có `id`: học viên 1 vẫn 2/3 và kết quả chỉ có 3 câu. `PUT` lại với `id` vừa nhận về: `id` câu 104
     không đổi.
  5. Xoá câu 103: học viên 1 thành 2/2. Học viên 2 nộp kèm câu trả lời cho câu 103 đã xoá: 200, `total` là 3.
  6. `PUT` với `id` câu của đề khác, hoặc một `id` gửi hai lần: 409 `exam_changed`, nội dung đề không đổi.

- [ ] **Step 2: Test chạy song song.** Thêm `TestSubmitWhileEditing`: mở transaction giữ khoá dòng đề
      (`SELECT … FROM exams WHERE id = $1 FOR UPDATE`), gọi nộp bài trong goroutine, đổi đáp án đúng trong transaction đó
      rồi commit. Điểm trả về phải theo đáp án mới.
      Thêm `TestManySubmitsSmallPool`: pool `MaxConns = 2`, 10 học viên nộp cùng lúc, tất cả trả 200 trong 10 giây.
- [ ] **Step 3:** `go test ./internal/app -run 'TestEditPublishedExam|TestSubmitWhileEditing|TestManySubmitsSmallPool'`.
      Expected: hai test đầu FAIL. `TestManySubmitsSmallPool` PASS ngay từ đầu: nó chốt rằng khoá thêm ở Step 5 không
      gây kẹt.
- [ ] **Step 4: `exam.Update`.** Trong một transaction, theo thứ tự:
  1. `UpdateExam` (khoá dòng đề).
  2. Dời chỗ tạm để không vướng UNIQUE và `options_one_correct_idx`: `position = -position` cho nhóm, câu, lựa chọn của
     đề; `is_correct = false` cho mọi lựa chọn.
  3. Xoá câu và lựa chọn của đề không có trong danh sách `id` gửi lên. Nhóm bị bỏ thì xoá **sau** bước 4, vì xoá nhóm
     kéo theo cả câu vừa được chuyển sang nhóm khác.
  4. Phần có `id` thì `UPDATE … WHERE id = $1` kèm điều kiện thuộc đúng đề / đúng câu; 0 dòng → `ErrStale`. Phần không
     có `id` thì tạo mới như `insertContent`.
  5. Chấm lại:

```sql
-- name: RegradeAnswers :exec
UPDATE attempt_answers aa
SET is_correct = COALESCE((SELECT o.is_correct FROM options o WHERE o.id = aa.option_id), false)
FROM attempts a
WHERE a.id = aa.attempt_id AND a.exam_id = $1;

-- name: RegradeAttempts :exec
UPDATE attempts a SET correct = s.correct, total = s.total
FROM (
    SELECT aa.attempt_id, count(*) FILTER (WHERE aa.is_correct)::int AS correct, count(*)::int AS total
    FROM attempt_answers aa JOIN attempts x ON x.id = aa.attempt_id
    WHERE x.exam_id = $1 GROUP BY aa.attempt_id
) s
WHERE a.id = s.attempt_id;
```

`id` lặp trong input → `ErrStale`. Handler đổi `ErrStale` thành 409 `exam_changed`, "Đề đã được sửa ở nơi khác. Vui
lòng tải lại trang rồi sửa lại." Thêm response 409 cho `PUT` trong openapi. `Create` bỏ qua mọi `id`.

- [ ] **Step 5: `attempt.Submit`.** Chuyển việc đọc đề và chấm vào trong transaction: khoá dòng đề bằng
      `SELECT id FROM exams WHERE id = $1 FOR SHARE`, rồi `exams.GetTx(ctx, tx, …)`. Không gọi `s.q` hay `s.exams.Get` khi transaction đang mở. Câu trả lời
      có `question_id` lạ thì bỏ qua; gửi ít nhất một câu mà không câu nào thuộc đề → `ErrExamChanged`.
- [ ] **Step 6: `attempt.Result`.** Chỉ đưa vào `sections` và `part_scores` những câu có dòng trong `attempt_answers`; nhóm
      không còn câu nào thì bỏ.
- [ ] **Step 7:** `cd apps/api && go test ./...`. Expected: PASS, gồm cả `TestExamFlow` và `TestToeicFlow` không sửa gì.
- [ ] **Step 8: Web.** `toInput` giữ `id` của nhóm, câu, lựa chọn. Sau khi lưu thành công gọi `setForm(toInput(data))`.
      `AttemptReview`: `sections` rỗng thì hiện "Đề đã được thay nên không còn phần xem lại từng câu." Chạy
      `make api-client && make test-web && make lint`, Expected: exit 0.
- [ ] **Step 9:** Commit: `feat: edit a published exam in place and regrade submitted attempts`

### Task 3: Bảng điểm cho cô

**Files:**

- Create: `apps/web/app/quan-tri/ket-qua/[id]/{page,ExamResults}.tsx`
- Modify: `apps/api/db/queries/attempts.sql`, `apps/api/internal/attempt/{service,handler}.go`,
  `apps/api/internal/app/app.go` (nhóm `staff`), `docs/openapi.yaml`, `apps/web/app/quan-tri/ExamAdmin.tsx`,
  `apps/web/app/ket-qua/[id]/AttemptReview.tsx`, `apps/web/app/(site)/chinh-sach-bao-mat/page.tsx:24`
- Test: `apps/api/internal/app/student_test.go`

**Interfaces:**

- Produces (API): `GET /v1/manage/exams/{id}/attempts` → `ExamAttempts`:

```yaml
ExamAttempts: { exam_title: string, attempts: [ExamAttempt] }
ExamAttempt:
  id, student_id: int64
  student_name, student_email: string
  mode: AttemptMode
  parts: integer[] | null
  status: submitted | running | expired # expired: quá deadline_at + attempt.Grace mà chưa nộp
  started_at: date-time
  submitted_at: date-time | null
  correct, total, duration_seconds: integer | null # null khi chưa nộp
```

- Produces (API): `AttemptResult.student_name: string | null`, có tên khi người xem không phải chủ bài.
- Produces (Go): `func (s *Service) ListForExam(ctx context.Context, examID int64) (ExamAttempts, error)`;
  `Result(ctx, viewerID, attemptID int64, staff bool)`.

- [ ] **Step 1: Test** `TestTeacherSeesResults`: học viên A nộp Thi thật, B đang làm Ôn luyện Part 5, C quá hạn chưa nộp
      (chỉnh `deadline_at` như trong `TestExamFlow`), cô tự làm một lượt. Kiểm tra:
  - danh sách có đúng 3 dòng, mới nhất trước, `status` đúng, không có lượt của cô, điểm của A khớp kết quả của A;
  - khách gọi → 401, học viên gọi → 403, đề không có → 404;
  - cô mở `GET /v1/attempts/{id}` của A → 200, `student_name` là tên A; A tự mở → `student_name` null; B mở → 404;
  - cô **nộp** hộ bài của B → 404 (quyền giáo viên chỉ áp cho việc xem).
- [ ] **Step 2:** `go test ./internal/app -run TestTeacherSeesResults`. Expected: FAIL (404 route).
- [ ] **Step 3: API.** Truy vấn `ListExamAttempts` nối `users`, lọc `u.role = 'student'`, sắp theo
      `a.started_at DESC, a.id DESC`, `LIMIT 500`. Thêm route, openapi, `make sqlc api-client`. Chạy lại Step 2, Expected: PASS; `go test ./...`
      PASS.
- [ ] **Step 4: Web.** `ExamAdmin`: link **Kết quả** cạnh "Xem thử". Trang bảng điểm theo mục 2.7 của spec, dùng
      `formatDuration`, `scoreColor`, bảng cuộn ngang như `AttemptHistory`. Nhãn trạng thái: "Đã nộp", "Đang làm", "Không
      nộp". Rỗng thì ghi "Chưa có học viên nào làm đề này." `AttemptReview`: có `student_name` thì hiện "Bài làm của …",
      ẩn lời khen và hai nút Làm lại / Làm đề khác, thay bằng link "← Kết quả của đề" về `/quan-tri/ket-qua/{exam_id}`.
- [ ] **Step 5: Chính sách bảo mật** (đọc skill `bct-compliance` trước). Sửa cuối câu ở dòng 24 thành: "lưu và hiển thị kết
      quả học tập của chính bạn; giáo viên của trung tâm xem được kết quả này để hướng dẫn bạn."
- [ ] **Step 6:** `make test-web && make lint`, Expected: exit 0. Commit: `feat: show teachers who took an exam and their scores`

### Task 4: Màn hình làm bài theo nhóm câu

**Files:**

- Create: `apps/web/app/lam-bai/[id]/{screens.ts,runner.check.ts,ExamIntro.tsx,QuestionCard.tsx,QuestionPalette.tsx}`
- Modify: `apps/web/app/lam-bai/[id]/{ExamRunner,ToeicModePicker}.tsx`, `Makefile` (`test-web`)

**Interfaces:**

- Consumes: `PublicQuestion.number` (Task 1).
- Produces:

```ts
export type Screen = { section: PublicExam['sections'][number]; questions: PublicQuestion[] };
export function toScreens(sections: PublicExam['sections'], parts: number[]): Screen[]; // parts rỗng = cả đề
export function screenOfSection(screens: Screen[], sectionId: number): number; // -1 khi không có
export function hasListening(sections: PublicExam['sections']): boolean; // có Part 1–4
```

- [ ] **Step 1: Test.** `runner.check.ts` dùng `node:assert/strict` như `review.check.ts`:
  - nhóm Part 7 có 3 câu → 1 màn hình 3 câu; Part 5 có 3 câu → 3 màn hình; Part 3 có 3 câu → 1 màn hình;
  - đề không có `part` (Grammar, 2 câu) → 2 màn hình;
  - `parts = [5]` chỉ còn màn hình của Part 5; nhóm không có câu nào thì bỏ;
  - `hasListening` là false với đề chỉ có Part 5–7.

  Thêm `node --no-warnings "apps/web/app/lam-bai/[id]/runner.check.ts"` vào `test-web`.

- [ ] **Step 2:** `make test-web`. Expected: FAIL, không tìm thấy `screens.ts`.
- [ ] **Step 3:** Viết `screens.ts` (chỉ `import type`, để node chạy thẳng). `make test-web`, Expected: PASS.
- [ ] **Step 4: Tách component, chưa đổi hành vi.** Chuyển phần giới thiệu sang `ExamIntro`, thẻ câu hỏi sang
      `QuestionCard` (`question, part, chosen, flagged, onChoose, onFlag`), bảng số sang `QuestionPalette`.
- [ ] **Step 5: Hiện theo nhóm** như bảng 2.3 của spec:
  - `cur` là chỉ số màn hình. Mỗi câu có phần tử `id="q-{id}"`; bấm số thì đổi màn hình rồi `scrollIntoView`; chuyển
    màn hình bằng Trước / Tiếp thì về đầu trang;
  - tiêu đề câu là `Câu {number}`; bảng số dùng `number`, chia cụm theo Part, viền đậm cho mọi câu đang hiện; `role="radiogroup"`
    có `aria-label="Câu {number}"`;
  - Part 6–7 có bài đọc: khung rộng tối đa 1400px, từ `xl` là hai cột, cột bài đọc `sticky` và tự cuộn; màn hình khác giữ
    khung 1140px như cũ;
  - audio Thi thật tới nhóm nào thì nhảy tới `screenOfSection` của nhóm đó, vẫn chỉ nhảy khi đổi nhóm.
- [ ] **Step 6: Ghi đúng loại đề.** `ToeicModePicker` nhận `listening: boolean`. Không có phần nghe: Thi thật ghi
      `{total} câu · {minutes} phút, có đồng hồ đếm giờ.`; Ôn luyện ghi `Không giới hạn giờ. Chọn Part muốn luyện:`.
      Trang không tìm thấy đề: nếu `GET /v1/me` trả 401 thì thêm "Nếu cô gửi link này cho bạn, hãy đăng nhập rồi mở lại."
      và nút Đăng nhập tới `/dang-nhap?next=/lam-bai/{id}`.
- [ ] **Step 7: Trình duyệt** (Chrome, API giả lập bằng Playwright như các lần trước, dữ liệu tự viết) ở 390, 1280, 1440px,
      với đề đủ 7 Part và đề chỉ có Reading. Không tràn ngang, không lỗi console, bấm số 150 thì thấy đúng câu 150.
- [ ] **Step 8:** `make test-web && make lint`, Expected: exit 0. Commit:
      `feat(web): show each TOEIC question group on one screen with the book's numbers`

### Task 5: Tự lưu và làm tiếp

**Files:**

- Create: `apps/web/app/lam-bai/[id]/progress.ts`
- Modify: `apps/web/app/lam-bai/[id]/{ExamRunner,ExamIntro}.tsx`, `apps/web/app/lam-bai/[id]/runner.check.ts`

**Interfaces:**

- Consumes: `Screen` (Task 4).
- Produces:

```ts
export type Progress = {
  v: 1;
  userId: number; // chủ bài làm, so với GET /v1/me
  attemptId: number;
  mode: 'exam' | 'practice';
  parts: number[];
  deadline: number; // giờ máy, ms
  answers: Record<number, number>;
  flags: number[];
  screen: number;
  audioAt: number; // giây
};
export const GRACE_MS = 120_000; // bằng attempt.Grace ở API
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function saveProgress(store: Store, examId: number, p: Progress): void; // không bao giờ throw
export function loadProgress(store: Store, examId: number): Progress | null; // sai dạng hoặc lỗi đọc → null
export function clearProgress(store: Store, examId: number): void;
export function belongsTo(p: Progress, userId: number): boolean;
export function isExpired(p: Progress, now: number): boolean; // now > deadline + GRACE_MS
export function keepKnown(p: Progress, questionIds: Set<number>): Progress; // bỏ câu không còn trong đề
```

- [ ] **Step 1: Test** trong `runner.check.ts` với store giả bằng `Map`:
  - lưu rồi đọc ra giống hệt; hai đề khác nhau không đè nhau;
  - JSON hỏng, `v: 2`, thiếu `answers`, hoặc `getItem` throw → `null`; `setItem` throw → `saveProgress` không throw;
  - `belongsTo` true với đúng `userId`, false với người khác;
  - `isExpired` false tại đúng `deadline + 120_000`, true sau đó 1 ms;
  - `keepKnown` bỏ câu trả lời và đánh dấu của câu lạ, giữ phần còn lại.
- [ ] **Step 2:** `make test-web`. Expected: FAIL. Viết `progress.ts` với khoá `msnhung.attempt.{examId}`. Chạy lại, Expected:
      PASS.
- [ ] **Step 3: Lưu.** Lưu khi `answers`, `flags`, `cur` đổi; vị trí audio lưu mỗi 5 giây trong nhịp đồng hồ sẵn có và khi
      `pagehide`. Xoá khi nộp xong, hoặc server trả `time_expired` / `exam_changed`. Mất mạng thì không xoá.
- [ ] **Step 4: Làm tiếp.** Khi trang tải và có bài lưu, xét từ trên xuống:

| Tình huống                                 | Kết quả                                                             |
| ------------------------------------------ | ------------------------------------------------------------------- |
| `GET /v1/me` là tài khoản khác `userId`    | Không hiện thẻ, không xoá                                           |
| `isExpired`                                | Xoá, báo "Bài làm dở lần trước đã quá giờ nộp nên không được chấm." |
| `GET /v1/attempts/{id}` trả 409 (chưa nộp) | Hiện thẻ "Bạn đang làm dở"                                          |
| trả 200 (đã nộp)                           | Xoá, trang giới thiệu như thường                                    |
| trả 401 hoặc lỗi mạng                      | Không xoá. 401 thì hiện phần đăng nhập sẵn có                       |

Thẻ ghi `Đã làm {n}/{total} câu · còn {mm:ss}` (Ôn luyện không ghi giờ), nút **Làm tiếp** và **Bỏ, làm lại từ đầu**. "Bỏ"
xoá bài lưu rồi hiện hai chế độ như thường. "Làm tiếp" phát audio từ `audioAt` ngay trong lần bấm đó để trình duyệt cho
phát. Còn trong hạn 2 phút chờ thì vào bài và tự nộp.

- [ ] **Step 5: Trình duyệt** (API giả lập): làm 3 câu, tải lại, Làm tiếp, 3 câu còn nguyên và đồng hồ không nhảy lên; từng
      dòng của bảng trên; chặn `localStorage` thì vẫn làm và nộp được.
- [ ] **Step 6:** `make test-web && make lint`, Expected: exit 0. Commit: `feat(web): save answers while taking an exam and resume after a reload`

### Task 6: Trang kết quả và nhắc lời giải

**Files:**

- Modify: `apps/web/app/ket-qua/[id]/AttemptReview.tsx`, `apps/web/app/quan-tri/nhap-de/ban-nhap/[id]/{DraftReview.tsx,review.ts,review.check.ts}`,
  `apps/web/app/quan-tri/nhap-de/[id]/BookOverview.tsx`, `docs/ocr-worker.md`

**Interfaces:**

- Produces: `export function missingExplanations(content: Content): number` trong `review.ts` (câu có `explanation` rỗng
  sau khi trim).

- [ ] **Step 1: Test** trong `review.check.ts`: đề 3 câu, lời giải `'x'`, `''`, `'  '` → 2. `make test-web`, Expected: FAIL. Viết
      hàm, chạy lại, Expected: PASS.
- [ ] **Step 2: DraftReview.** Nút đổi tên thành "AI viết lời giải". `publish()` gộp hai cảnh báo vào một hộp xác nhận, chỉ
      hiện dòng có số lớn hơn 0: `Còn {n} chỗ chưa kiểm tra.` và `{m} câu chưa có lời giải, học viên sẽ chỉ thấy đáp án
đúng. Sau khi tạo đề thì không dùng được nút "AI viết lời giải" cho đề này nữa.`, kết thúc bằng `Vẫn tạo đề?`
- [ ] **Step 3: BookOverview.** Dưới nút đăng tất cả thêm dòng: "Đề chưa có lời giải thì học viên chỉ thấy đáp án đúng. Mở
      từng đề để tạo lời giải trước khi đăng."
- [ ] **Step 4: AttemptReview.** Hai nút bật/tắt `aria-pressed` "Tất cả ({total})" và "Chỉ câu sai ({wrong})"; ô chọn Part khi
      có từ 2 Part. Nhóm không còn câu nào sau khi lọc thì ẩn cả audio và bài đọc. Số câu dùng `number`. Lọc ra rỗng thì ghi
      "Không có câu nào sai trong phần này."
- [ ] **Step 5: Trình duyệt** ở 390 và 1440px với bài 200 câu giả lập: lọc câu sai, lọc Part, kết hợp cả hai.
- [ ] **Step 6:** `make test-web && make lint`, Expected: exit 0. Commit:
      `feat(web): filter the result page and warn about missing explanations`

### Task 7: Chạy thật và tài liệu

**Files:**

- Modify: `docs/progress.md`, `docs/architecture.md`

- [ ] **Step 1:** `make test`, `make lint`, `pnpm format:check`, `pnpm --filter web build`. Expected: tất cả exit 0.
- [ ] **Step 2: Chạy thật trên dev stack, không giả lập API.** Đăng ký một học viên qua trang web, tên
      `[Dữ liệu mẫu] Học viên thử` (tài khoản này ở lại DB dev). Mở đề Test 3 đã có:
  - Thi thật: audio phát, câu chuyển theo audio, tải lại trang rồi làm tiếp, nộp, xem kết quả, lọc câu sai;
  - Ôn luyện Part 3: nghe lại một nhóm.
  - Đề Test 3 có trước cột `number` nên không cho thấy số câu đúng sách. Báo cáo phải ghi phần số câu mới kiểm chứng bằng
    test và API giả lập.
- [ ] **Step 3: Phần của cô cần đăng nhập giáo viên**, mà mật khẩu nằm trong `.env` nên không đọc. Nhờ người dùng thử: mở Kết
      quả của đề Test 3, sửa đáp án một câu, xem điểm của học viên thử đổi theo. Ghi rõ trong báo cáo là phần này chờ người
      dùng.
- [ ] **Step 4:** `docs/progress.md` thêm mục "Sinh viên làm đề" với S1–S6, ghi đúng phần nào đã chạy thật và phần nào mới giả
      lập. `docs/architecture.md`: sửa đề tại chỗ và chấm lại. Commit: `docs: record the student exam experience work`
