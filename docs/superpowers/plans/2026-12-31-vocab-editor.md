# Phần 1: Bảng nhập và sửa kho từ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cô gõ từ vào bảng chia cột sẵn, nhập `.csv`, mở lại kho đã nhập để thêm, sửa, xóa từ mà không làm lệch mốc của lớp.

**Architecture:**

- Server: `parse` trả cả dòng thiếu ô; thêm `GET /v1/manage/vocab-sets/{id}` và `PUT …/{id}/words` nhận
  `{update, delete, add}`, làm trong một transaction, giữ nguyên `id` của từ không bị xóa.
- Web: logic thuần nằm ở `rows.ts` (có `rows.check.ts`), một component `WordGrid` dùng cho mọi trang, trang tạo và trang sửa riêng.
- Không có migration.

**Tech Stack:** Go chi + pgx + sqlc, Next.js 16 + React 19 + Tailwind v4. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-31-vocab-editor-ai-design.md` (mục 3, 4, 6)

## Global Constraints

- Nhánh `feat/vocab-editor-ai`. Mỗi task một commit, Conventional Commits, kết thúc bằng
  `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Không đẩy nhánh lên remote, người dùng tự làm.
- Code và comment tiếng Anh. Chữ trên giao diện tiếng Việt.
- Đổi route hay schema thì sửa `docs/openapi.yaml` và chạy `make api-client` trong cùng commit.
- Không sửa tay `apps/api/internal/store`; sửa `db/queries/*.sql` rồi `make sqlc`.
- Màu lấy từ token (`tint-*`, `danger`, `brand*`), không viết mã hex. Nút cao từ 44px, dùng class trong `quan-tri/ui.tsx`.
- Giới hạn: 1–5000 từ mỗi kho, 500 ký tự mỗi ô, 50 dòng mỗi trang, bảng mới có 10 dòng trống.
- Note in đậm, đúng nguyên văn:
  - sửa kho: "Bấm vào ô để sửa. Sửa xong nhớ bấm Lưu thay đổi, chưa bấm Lưu thì chưa có gì thay đổi."
  - tạo kho: "Bấm vào ô để gõ. Mỗi dòng cần có Từ và Nghĩa. Nhập xong nhớ bấm Lưu kho."
- Xóa dòng có chữ thì **luôn** qua popup `useConfirm`. Dòng trống chưa lưu thì xóa luôn.
- Dữ liệu thử ghi `[Dữ liệu mẫu]`. Không đọc file bí mật, không xóa dữ liệu DB dev, không commit `từ vựng.csv` / `từ vựng.pdf`.
- Test tích hợp cần Docker và `TEST_DATABASE_URL`. **Test bị skip không tính là pass**: nhờ người dùng bật Docker trước Task 2.

## Review Focus

1. **Sửa ô khi đang lọc hoặc tìm:** dòng đang gõ không được biến mất giữa chừng vì nó không còn khớp bộ lọc (Task 4).
2. **File `.csv` lưu từ Excel không phải UTF-8:** chữ Việt thành `�`. Phải báo cách lưu lại, không được đổ chữ hỏng vào bảng
   (Task 4).
3. **Bảng dán không có cột STT mà từ đầu tiên là "word":** không được nhầm là dòng tiêu đề rồi bỏ mất (Task 1).
4. **File Excel đánh sẵn STT cho nhiều dòng còn trống:** các dòng đó bỏ qua, không hiện thành hàng loạt dòng lỗi (Task 1).
5. **Bấm menu bên trái khi chưa lưu:** cũng phải hỏi lại, không chỉ link quay về (Task 4).

## Cấu trúc file

| File                                                      | Việc                                             |
| --------------------------------------------------------- | ------------------------------------------------ |
| `apps/api/internal/vocab/parse.go` + `parse_test.go`      | Nhận bảng có hoặc không có STT, giữ dòng thiếu ô |
| `apps/api/internal/vocab/edit.go` (mới)                   | `GetDeck`, `SaveWords` và hai handler            |
| `apps/api/internal/vocab/manage.go`                       | Tách phần kiểm chữ; bỏ `AppendWords` ở Task 5    |
| `apps/api/db/queries/vocab.sql`                           | Query cho sửa kho                                |
| `apps/api/internal/app/deck_edit_test.go` (mới)           | Test tích hợp `PUT`                              |
| `apps/web/app/quan-tri/tu-vung/rows.ts` + `rows.check.ts` | Logic thuần của bảng                             |
| `apps/web/app/quan-tri/tu-vung/WordGrid.tsx` (mới)        | Bảng, dán, tìm, lọc, phân trang, popup xóa       |
| `apps/web/app/quan-tri/tu-vung/table-file.ts` (mới)       | Đọc chữ dán hoặc `.csv` qua route `parse`        |
| `apps/web/app/quan-tri/tu-vung/useUnsaved.ts` (mới)       | Hỏi lại khi rời trang chưa lưu                   |
| `apps/web/app/quan-tri/tu-vung/moi/` (mới)                | `page.tsx`, `NewDeck.tsx`                        |
| `apps/web/app/quan-tri/tu-vung/[id]/` (mới)               | `page.tsx`, `DeckEditor.tsx`                     |
| `apps/web/app/quan-tri/tu-vung/DeckList.tsx` (mới)        | Danh sách kho, thay `DeckImport.tsx` (xóa)       |

---

### Task 1: `parse` giữ dòng thiếu ô, tự nhận cột STT

**Files:** Modify `apps/api/internal/vocab/parse.go`, `parse_test.go`, `apps/api/internal/app/class_test.go` (`TestVocabDecks`),
`docs/openapi.yaml`; regenerate `packages/api-client/src/schema.d.ts`.

**Interfaces:** Produces `ParseTable(text string) ([]Word, []RowError)`, chữ ký không đổi. `[]Word` gồm cả dòng thiếu Từ, thiếu
Nghĩa hoặc có ô quá dài. `[]RowError` chỉ còn: hỏng định dạng, ô mở ngoặc kép làm dính dòng, quá 5000 dòng.

- [ ] **Step 1: Sửa và thêm case trong `TestParseTable`**

```go
// changed: these rows now come back so the teacher can fix them in the grid
{name: "missing meaning", in: "STT\tTừ\tNghĩa\n1\tlocal\tđịa phương\n2\tcase\t",
	wantWords: []Word{{Word: "local", Meaning: "địa phương"}, {Word: "case"}}},
{name: "missing word", in: "1\t\tchính phủ", wantWords: []Word{{Meaning: "chính phủ"}}},
{name: "cell too long", in: "1\tword\t" + long, wantWords: []Word{{Word: "word", Meaning: long}}},
// new
{name: "no STT column", in: "go\tđi\t\tv.\ncome\tđến",
	wantWords: []Word{{Word: "go", Meaning: "đi", PartOfSpeech: "v."}, {Word: "come", Meaning: "đến"}}},
{name: "header without STT", in: "Từ,Nghĩa\ngo,đi", wantWords: []Word{{Word: "go", Meaning: "đi"}}},
{name: "no STT and the first word is \"word\"", in: "word\ttừ ngữ\ngo\tđi",
	wantWords: []Word{{Word: "word", Meaning: "từ ngữ"}, {Word: "go", Meaning: "đi"}}},
{name: "blank STT cells still are the STT column", in: "\tgo\tđi\n\tcome\tđến",
	wantWords: []Word{{Word: "go", Meaning: "đi"}, {Word: "come", Meaning: "đến"}}},
{name: "numbered but empty rows are skipped", in: "1\tgo\tđi\n2\t\t\n3\t\t", wantWords: []Word{{Word: "go", Meaning: "đi"}}},
```

- [ ] **Step 2:** `cd apps/api && go test ./internal/vocab -run TestParseTable` → FAIL ở các case trên.
- [ ] **Step 3: Sửa `ParseTable`.** Tính một lần `first` = 1 (có STT) hoặc 0, dùng `cell(first+0)…cell(first+5)`:
  - dòng 1 là tiêu đề có STT khi `isHeader(cell(0), cell(1))` như cũ → `first = 1`;
  - dòng 1 là tiêu đề không STT khi ô 0 là `word`/`từ`/`từ vựng` **và** ô 1 (chữ thường) bắt đầu bằng `nghĩa` hoặc bằng
    `meaning` → `first = 0`;
  - không có tiêu đề: xét dòng dữ liệu đầu tiên, ô 0 trống hoặc `strconv.Atoi` đọc được → 1, còn lại → 0;
  - dòng mà sáu ô chữ đều trống thì bỏ qua. Bỏ lệnh gọi `wordProblem` (vẫn dùng ở `checkWords`).
- [ ] **Step 4:** Trong `TestVocabDecks`, lời gọi `parse` đầu tiên giờ mong đợi 2 từ, `Words[1]["word"] == "case"`, 0 lỗi.
- [ ] **Step 5:** Sửa mô tả `parseDeck` trong `openapi.yaml`: cột STT có thể vắng; dòng thiếu ô vẫn nằm trong `words`; `errors` chỉ
      gồm dòng không đọc được. Chạy `make api-client`.
- [ ] **Step 6:** `go test ./internal/vocab ./internal/app -run 'TestParseTable|TestVocabDecks|OpenAPI'` → PASS.
- [ ] **Step 7:** Commit `feat(api): keep incomplete rows when reading a pasted word table`.

---

### Task 2: API xem và sửa từ trong kho

**Files:** Create `apps/api/internal/vocab/edit.go`, `apps/api/internal/app/deck_edit_test.go`. Modify `db/queries/vocab.sql`,
`internal/vocab/manage.go`, `internal/app/app.go`, `docs/openapi.yaml`; regenerate store và api-client.

**Interfaces:** Produces

```go
type DeckDetail struct {
	DeckSummary
	Words []Word `json:"words"`
}
type WordUpdate struct {
	ID int64 `json:"id"`
	WordInput
}
type WordChanges struct {
	Update []WordUpdate `json:"update"`
	Delete []int64      `json:"delete"`
	Add    []WordInput  `json:"add"`
}
var ErrChanged = errors.New("word bank changed elsewhere") // 409
var errEmptyDeck = errors.New("a word bank needs a word")  // 422
func (s *Service) GetDeck(ctx context.Context, id int64) (DeckDetail, error)
func (s *Service) SaveWords(ctx context.Context, id int64, update []Word, del []int64, add []Word) (DeckDetail, error)
func validWords(in []WordInput) ([]Word, map[string]string) // checkWords minus the "no words" rule; checkWords calls it
func (s *Service) GetDeckHandler(w http.ResponseWriter, r *http.Request)
func (s *Service) SaveWordsHandler(w http.ResponseWriter, r *http.Request)
```

TypeScript sau `make api-client`: `Schemas['DeckDetail']`, `Schemas['WordChanges']`, `Schemas['VocabWordUpdate']`.

- [ ] **Step 1: Viết `TestEditDeck`** (dùng `createDeck`, `userID`, `registerStudent` có sẵn). Dựng: kho 10 từ; lớp A kết thúc buổi
      thường 1–3 rồi 4–5 (mốc 5); lớp B cùng kho, buổi 1–2 (mốc 2); học sinh đánh dấu đã nhớ `word2`, `word3` qua
      `PUT /v1/me/known-words`. Lấy `ids` từ `GET /v1/manage/vocab-sets/{id}`, rồi gửi:

```go
var got deckDetail // deckSummary + Words []struct{ ID int64; Word, Meaning, Family string }
teacher.json("PUT", path+"/words", map[string]any{
	"update": []map[string]any{{"id": ids[2], "word": " THREE ", "meaning": "ba"}},
	"delete": []int64{ids[1], ids[4], ids[8]}, // word2, word5, word9
	"add":    []map[string]any{{"word": "new", "meaning": "mới"}},
}, 200, &got)
// words, in order: word1 THREE word4 word6 word7 word8 word10 new; got.WordCount == 8
// got.Words[1].ID == ids[2]
// SELECT position FROM vocab_words WHERE set_id = $1 ORDER BY position  → 1..8
// class A: progress 3, sessions {1–2, 3–3}; class B: progress 1, session {1–1}
// student GET /v1/me/known-words → [ids[2]]
```

- [ ] **Step 2: Viết `TestEditDeckRefusals`**, mỗi dòng gửi `PUT` rồi so `GET` trước và sau phải giống hệt:

| Gửi                                                                 | Mã  |
| ------------------------------------------------------------------- | --- |
| `update` hợp lệ + `delete` có id 999999                             | 409 |
| `delete` id của kho khác                                            | 409 |
| cùng một id ở `update` và `delete`; hoặc lặp hai lần trong `delete` | 409 |
| xóa hết, không thêm                                                 | 422 |
| `add` có dòng thiếu nghĩa                                           | 422 |
| kho 5000 từ, thêm 1                                                 | 422 |
| kho công khai (id lấy từ `GET /v1/vocab-sets`), cả `GET` lẫn `PUT`  | 404 |
| học sinh gọi `GET` và `PUT`                                         | 403 |

Thêm: xóa hết 3 từ cũ và thêm 1 từ mới trong cùng lần gửi → 200; `{}` → 200, kho không đổi.

- [ ] **Step 3:** `go test ./internal/app -run TestEditDeck` → FAIL (404 vì chưa có route), **không** phải SKIP.
- [ ] **Step 4: Thêm query vào `vocab.sql`**, đổi `LockDeck` thành `… WHERE id = $1 AND NOT public FOR UPDATE`, chạy `make sqlc`:

```sql
-- name: GetDeck :one
SELECT s.id, s.title, s.public,
       (SELECT count(*) FROM vocab_words w WHERE w.set_id = s.id)::int AS word_count,
       (SELECT count(*) FROM classes c WHERE c.vocab_set_id = s.id)::int AS class_count
FROM vocab_sets s WHERE s.id = $1 AND NOT s.public;

-- name: CountWordsOfDeck :one
SELECT count(*)::int FROM vocab_words WHERE set_id = @set_id AND id = ANY(@ids::bigint[]);

-- name: UpdateVocabWord :exec
UPDATE vocab_words SET word = $2, ipa = $3, part_of_speech = $4, meaning = $5, example = $6, family = $7 WHERE id = $1;

-- name: ShiftClassProgress :exec
-- Before the words go: every class on this bank loses as many steps as words it had passed.
UPDATE classes c SET progress = c.progress - (
    SELECT count(*) FROM vocab_words w WHERE w.id = ANY(@ids::bigint[]) AND w.position <= c.progress)::int
WHERE c.vocab_set_id = @set_id;

-- name: ShiftClassSessions :exec
-- Same for the history, so "Buổi trước" still opens the same words. A range that is gone keeps its line.
UPDATE class_sessions s
SET to_pos = GREATEST(s.to_pos - d.upto, 1), from_pos = LEAST(s.from_pos - d.before, GREATEST(s.to_pos - d.upto, 1))
FROM (SELECT x.id, (count(*) FILTER (WHERE w.position <= x.to_pos))::int AS upto,
             (count(*) FILTER (WHERE w.position < x.from_pos))::int AS before
      FROM class_sessions x
      JOIN classes c ON c.id = x.class_id
      JOIN vocab_words w ON w.set_id = c.vocab_set_id AND w.id = ANY(@ids::bigint[])
      WHERE c.vocab_set_id = @set_id
      GROUP BY x.id) d
WHERE d.id = s.id;

-- name: DeleteVocabWords :exec
DELETE FROM vocab_words WHERE set_id = @set_id AND id = ANY(@ids::bigint[]);

-- name: NegateWordPositions :exec
-- UNIQUE (set_id, position) is checked row by row: move out of the way first, then number again.
UPDATE vocab_words SET position = -position WHERE set_id = $1;

-- name: RenumberWords :exec
UPDATE vocab_words w SET position = n.n
FROM (SELECT id, (row_number() OVER (ORDER BY position DESC))::int AS n FROM vocab_words WHERE set_id = $1) n
WHERE n.id = w.id;
```

- [ ] **Step 5: Viết `edit.go`.** `SaveWords` chạy trong một `pgx.BeginFunc` theo đúng thứ tự: `LockDeck` (không có dòng →
      `ErrNotFound`); id của `update` + `delete` không lặp và `CountWordsOfDeck` bằng số id, sai → `ErrChanged`; tổng mới từ 1 đến
      `MaxRows`, sai → `errEmptyDeck` / `errTooMany`; `ShiftClassProgress`, `ShiftClassSessions`; `UpdateVocabWord` từng từ;
      `DeleteVocabWords`, `NegateWordPositions`, `RenumberWords`; `insertWords` sau từ cuối. Các bước chỉ dành cho xóa thì bỏ qua khi
      `del` rỗng. Trả `GetDeck` sau khi commit. Handler dùng `httpx.DecodeLimit(…, MaxImportBytes)`, thông báo:
  - 404 "Không tìm thấy kho từ.";
  - 409 `conflict` "Kho vừa được sửa ở nơi khác, cô tải lại trang rồi sửa lại.";
  - 422 `words`: "Kho cần ít nhất 1 từ. Muốn bỏ cả kho thì dùng nút Xóa ở danh sách kho." hoặc "Một kho có tối đa 5000 từ."
- [ ] **Step 6:** Mount trong nhóm `staff`: `r.Get("/manage/vocab-sets/{id}", …)`, `r.Put("/manage/vocab-sets/{id}/words", …)`. Thêm vào
      `openapi.yaml`: `getDeck`, `saveDeckWords`; schema `DeckDetail` (`allOf` `DeckSummary` + `words: VocabWord[]`), `VocabWordUpdate`
      (như `VocabWordInput` thêm `id` bắt buộc), `WordChanges` (ba mảng, không bắt buộc, `maxItems: 5000`). `make api-client`.
- [ ] **Step 7:** `go test ./...` → PASS, không SKIP; `golangci-lint run ./...` sạch.
- [ ] **Step 8:** Commit `feat(api): edit the words of a class word bank`.

---

### Task 3: Logic thuần của bảng (`rows.ts`)

**Files:** Create `apps/web/app/quan-tri/tu-vung/rows.ts`, `rows.check.ts`. Modify `Makefile` (thêm dòng vào `test-web`).

**Interfaces:** Produces

```ts
export type FieldKey = 'word' | 'meaning' | 'family' | 'part_of_speech' | 'ipa' | 'example';
export const FIELDS: { key: FieldKey; label: string }[]; // Từ, Nghĩa, Họ của từ, Từ loại, Phiên âm, Ví dụ
export type Row = Record<FieldKey, string> & { key: number; id?: number }; // key: React key, unique per page load
export type Saved = Record<FieldKey, string> & { id: number };
export type Changes = { update: Saved[]; delete: number[]; add: Record<FieldKey, string>[] };
export function blankRows(n: number): Row[];
export function rowsOf(words: (Partial<Record<FieldKey, string>> & { id?: number })[]): Row[];
export function isBlank(row: Row): boolean; // no id and no text
export function problems(row: Row): Partial<Record<FieldKey, string>>; // {} for a blank row
export function changesOf(saved: Saved[], rows: Row[]): Changes; // trimmed; blank rows ignored
export function countChanges(c: Changes): number;
export function appendRows(rows: Row[], words: Parameters<typeof rowsOf>[0]): Row[]; // drops trailing blank rows, then adds
export function badKeys(rows: Row[]): Set<number>;
export function matchKeys(rows: Row[], query: string): Set<number>; // word or meaning, case-insensitive
```

- [ ] **Step 1: Viết `rows.check.ts`** theo kiểu `lib/ranges.check.ts`:

```ts
const saved = [w(1, 'go', 'đi'), w(2, 'come', 'đến')]; // w(): a Saved with empty other fields
const rows = rowsOf(saved);
assert.equal(countChanges(changesOf(saved, rows)), 0);
const see = rowsOf([{ word: 'see', meaning: 'thấy' }]);
const c = changesOf(saved, [{ ...rows[0]!, meaning: ' đi lại ' }, ...see, ...blankRows(2)]);
assert.deepEqual([c.update.length, c.update[0]!.id, c.update[0]!.meaning], [1, 1, 'đi lại']);
assert.deepEqual(c.delete, [2]);
assert.deepEqual(
  c.add.map((a) => a.word),
  ['see'],
);
assert.deepEqual(changesOf(saved, [{ ...rows[0]!, word: 'go ' }, rows[1]!]).update, []); // only a trailing space
assert.deepEqual(problems(blankRows(1)[0]!), {});
assert.deepEqual(problems(rowsOf([{ word: 'go' }])[0]!), { meaning: 'Thiếu nghĩa' });
const emptied = problems({ ...rows[0]!, word: ' ', meaning: '' }); // a stored word is never "blank"
assert.deepEqual(emptied, { word: 'Thiếu từ', meaning: 'Thiếu nghĩa' });
const long = (ch: string, n: number) => rowsOf([{ word: 'a', meaning: ch.repeat(n) }])[0]!;
assert.deepEqual(problems(long('ă', 501)), { meaning: 'Tối đa 500 ký tự' });
assert.deepEqual(problems(long('😀', 500)), {}); // counted like Go runes
assert.equal(appendRows([...rows, ...blankRows(10)], [{ word: 'x', meaning: 'y' }]).length, 3);
assert.deepEqual([...matchKeys(rows, 'ĐẾN')], [rows[1]!.key]);
assert.equal(new Set([...blankRows(5), ...rowsOf(saved)].map((r) => r.key)).size, 7);
```

- [ ] **Step 2:** `node --no-warnings apps/web/app/quan-tri/tu-vung/rows.check.ts` → FAIL (chưa có `rows.ts`).
- [ ] **Step 3:** Viết `rows.ts` (không import React hay alias `@/`, để Node chạy thẳng được); thêm lệnh check vào `Makefile`.
- [ ] **Step 4:** Chạy lại → `rows.check.ts: ok`; `pnpm --filter web typecheck` → PASS.
- [ ] **Step 5:** Commit `feat(web): row logic for the word grid`.

---

### Task 4: `WordGrid` và trang tạo kho

**Files:** Create `WordGrid.tsx`, `table-file.ts`, `useUnsaved.ts`, `moi/page.tsx`, `moi/NewDeck.tsx` (trong
`apps/web/app/quan-tri/tu-vung/`). Modify `apps/web/scripts/mock-api.mjs`.

**Interfaces:**

- Consumes: Task 3; `browserApi`, `errorText`; `useConfirm`, `field`, `card`, `primary`, `outline`, `quiet`.
- Produces:

```ts
// table-file.ts: one text table → words, through POST /v1/manage/vocab-sets/parse
export type Table = { words: Schemas['VocabWordInput'][]; warnings: string[] }; // "Dòng 7: …" per RowError
export async function readTable(text: string): Promise<Table>; // throws Error(message for the teacher)
export async function readCsv(file: File): Promise<Table>;
// useUnsaved.ts: returns guard(go): runs go at once, or asks first when there is unsaved work
type Ask = ReturnType<typeof useConfirm>['ask'];
export function useUnsaved(dirty: boolean, ask: Ask): (go: () => void) => void;
// WordGrid.tsx
export function WordGrid(props: {
  rows: Row[];
  setRows: Dispatch<SetStateAction<Row[]>>;
  note: string; // rendered bold above the table
  saved?: Saved[]; // the bank as stored: tints changed cells, gives the delete popup its details
  classCount?: number;
}): JSX.Element;
```

- [ ] **Step 1: `table-file.ts`.** `readCsv` đọc `file.text()`; có ký tự `\uFFFD` thì ném lỗi "File không phải UTF-8 nên chữ tiếng
      Việt bị hỏng. Trong Excel chọn Lưu thành → CSV UTF-8 rồi chọn lại file.".
- [ ] **Step 2: `useUnsaved.ts`.** Khi `dirty`: chặn `beforeunload`; nghe `click` ở pha capture trên `document`, gặp `a[href]` nội bộ
      (không phím phụ, không `target`) thì chặn lại và hỏi, đồng ý mới `router.push`. Popup: tiêu đề "Rời trang mà chưa lưu?", nội dung
      "Những gì cô vừa nhập hoặc sửa sẽ mất.", nút "Rời trang".
- [ ] **Step 3: `WordGrid.tsx`.**
  - Trên cùng: `note` in đậm trong khung `bg-tint-cream`; ô tìm "Tìm từ hoặc nghĩa"; ô tích "Chỉ hiện dòng cần sửa (N)" khi N > 0;
    "Từ 1–50 / 1200", nút Trước, Sau.
  - Bộ lọc lưu **tập `key`** chụp lúc gõ ô tìm hoặc tích ô lọc (`matchKeys`, `badKeys`), không tính lại khi sửa ô, để dòng đang sửa
    không biến mất. Thêm dòng (nút, dán, file) thì xóa bộ lọc và tới trang cuối.
  - Ô nhập là `<input>` cao 44px, `aria-label` "Nghĩa, dòng 12". Ô lỗi: `bg-danger/10`, `aria-invalid`, chữ lỗi dưới ô. Ô khác bản
    `saved`: `bg-tint-mint`. Cột STT và Từ `sticky left`.
  - Dán: chỉ chặn khi nội dung có dấu tab → `readTable` → `setRows(r => appendRows(r, words))`; `warnings` hiện trên bảng.
  - "+ Thêm dòng", "+ Thêm 10 dòng". Nút xóa từng dòng `aria-label` "Xóa dòng 12".
  - Xóa: `isBlank` thì xóa luôn. Dòng chưa lưu: popup "Xóa dòng này?". Dòng có `id`: popup "Xóa từ “local”?", nút "Xóa từ", nội dung
    ba ý ở mục 4.3 của spec (ý về lớp chỉ khi `classCount > 0`) và câu "Từ chỉ bị xóa hẳn khi cô bấm Lưu thay đổi."
- [ ] **Step 4: `NewDeck.tsx` và `page.tsx`** (theo mẫu `lop/[id]/page.tsx`: `metadata`, `instant = false`). Tên kho (tối đa 200), nút chọn
      `.csv`, `WordGrid` với `blankRows(10)`, chân bảng dính đáy: "N từ", "Hủy", "Lưu kho (N từ)". Nút Lưu khóa khi đang gửi, tên trống,
      không có từ, hoặc `badKeys` khác rỗng. Lưu: `POST /v1/manage/vocab-sets`, đặt lại form trống (Next giữ trang cũ trong bộ nhớ)
      rồi `router.push('/quan-tri/tu-vung/{id}')`.
- [ ] **Step 5: `mock-api.mjs`:** thêm `POST …/parse` (tách tab), `POST /v1/manage/vocab-sets`, `GET …/:id`, `PUT …/:id/words`; một kho mẫu
      `[Dữ liệu mẫu]` 120 từ có 2 lớp dùng.
- [ ] **Step 6:** `pnpm --filter web typecheck && pnpm --filter web lint` → sạch.
- [ ] **Step 7: Thử trên Chrome với mock**, ở 1440px và 390px, ghi kết quả từng dòng:
  - gõ 2 dòng, 8 dòng trống bỏ qua, lưu gửi đúng 2 từ; thiếu nghĩa thì ô đỏ và nút Lưu khóa;
  - tìm "go", sửa ô Từ thành "gone": dòng không biến mất; tích "Chỉ hiện dòng cần sửa", điền nghĩa: dòng vẫn còn;
  - dán bảng 3 cột từ Excel vào dòng giữa: thêm xuống cuối, không đè; dán một chữ thường: vào đúng ô;
  - `.csv` lưu ANSI: báo lỗi UTF-8, bảng không đổi;
  - bấm menu "Lớp học" khi chưa lưu: hiện popup, "Hủy" thì ở lại và chữ còn nguyên;
  - xóa dòng trống: mất ngay; xóa dòng có chữ: hỏi trước.
- [ ] **Step 8:** Commit `feat(web): type a word bank into a grid`.

---

### Task 5: Trang xem / sửa kho, dọn đường cũ

**Files:** Create `apps/web/app/quan-tri/tu-vung/[id]/page.tsx`, `[id]/DeckEditor.tsx`, `DeckList.tsx`. Modify `tu-vung/page.tsx`. Delete
`DeckImport.tsx`. API: xóa `AppendWords`, `AppendWordsHandler`, `wordsInput`, route `POST …/words`, schema `WordsInput` và `WordCount`,
query `MaxWordPosition` nếu không còn ai dùng.

**Interfaces:** Consumes `WordGrid`, `useUnsaved`, `readCsv`, `changesOf`, `countChanges`, `Schemas['DeckDetail']`.

- [ ] **Step 1: `DeckEditor({ id })`.** Tải bằng `GET`; đang tải, không tìm thấy ("Không tìm thấy kho từ này."), lỗi mạng (có nút
      "Tải lại"). Tiêu đề, "1200 từ · 2 lớp đang dùng", nút "Thêm từ file" nhận `.csv` (thêm vào cuối bảng, chưa lưu). Chân bảng:
      "**Chưa lưu:** thêm X, sửa Y, xóa Z", "Bỏ thay đổi" (hỏi lại), "Lưu thay đổi". Lưu gửi `changesOf`, nhận `DeckDetail` mới và dựng lại
      bảng từ đó, hiện "Đã lưu." (`role="status"`). Lỗi thì giữ nguyên những gì cô đã sửa. Khi đang lưu thì bảng nằm trong
      `<fieldset disabled>` để chữ gõ thêm không bị mất.
- [ ] **Step 2: `DeckList.tsx`:** phần danh sách của `DeckImport.tsx` cũ, nút "Tạo kho mới" → `/moi`, "Xem / sửa từ" → `/{id}`, "Xóa" và khung
      lưu ý giữ nguyên. Xóa `DeckImport.tsx`.
- [ ] **Step 3:** Xóa phần API cũ. Trong `TestVocabDecks`, thay hai lời gọi `POST …/words` bằng `PUT` với `add`: lần đầu 200 và
      `word_count` 3, sau khi xóa kho thì 404. Chạy `make sqlc api-client`.
- [ ] **Step 4:** `grep -rn "appendDeckWords\|AppendWords\|WordsInput" apps packages docs/openapi.yaml` (bỏ `node_modules`, `.next`) → không có kết quả.
      `cd apps/api && go test ./...`, `make test-web`, `make lint` → PASS.
- [ ] **Step 5:** Commit `feat(web): review and edit a saved word bank`.

---

### Task 6: Kiểm trên hệ thống thật và ghi lại

**Files:** Modify `docs/progress.md`.

- [ ] **Step 1:** Nhờ người dùng bật Docker nếu chưa bật, `make dev`, `make test`, `make lint`, `pnpm --filter web build` → tất cả PASS.
- [ ] **Step 2: Chạy thật** với dữ liệu tự tạo tên `[Dữ liệu mẫu]`, không đụng kho 1200 từ đang có:
  - tạo kho 45 từ bằng `.csv`, tạo lớp, kết thúc buổi 1–20; học sinh mẫu đánh dấu đã nhớ từ 6;
  - xóa từ 5 và từ 30, sửa từ 6, thêm 1 từ → kho 44 từ, mốc lớp 19, "Buổi trước" mở 1–19, buổi tới bắt đầu từ 20, dấu "Đã nhớ" của
    từ vừa sửa vẫn còn;
  - mở kho ở hai tab, tab 1 xóa một từ rồi lưu, tab 2 sửa đúng từ đó rồi lưu → báo 409, chữ ở tab 2 còn nguyên;
  - xem ở 390px và 1440px.
- [ ] **Step 3:** Đo trang sửa với kho 1200 từ tự sinh: gõ chữ không bị khựng, đổi trang dưới một giây.
- [ ] **Step 4:** Ghi mục "Bảng nhập và sửa kho từ" vào `docs/progress.md`: việc đã xong, cách kiểm, điều chưa kiểm.
- [ ] **Step 5:** Commit `docs: record the word bank editor`. Báo người dùng xem thử, **dừng ở đây** trước Phần 2.
