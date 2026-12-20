package app

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"

	"msnhung/api/internal/config"
)

// teacherClient seeds the teacher account and returns a signed-in browser client.
func teacherClient(t *testing.T, a *App, base string) *client {
	t.Helper()
	if _, err := a.Seed(context.Background()); err != nil {
		t.Fatal(err)
	}
	c := newClient(t, base, false)
	c.json("POST", "/v1/auth/login", map[string]string{"email": "teacher@example.com", "password": "teacher-pass-123"}, 200, nil)
	return c
}

type importBook struct {
	ID     int64
	Kind   string
	Status string
	Drafts []struct {
		ID        int64
		TestNo    int    `json:"test_no"`
		Status    string `json:"status"`
		FlagCount int    `json:"flag_count"`
		ExamID    *int64 `json:"exam_id"`
	}
}

func createBook(t *testing.T, c *client) importBook {
	t.Helper()
	var b importBook
	c.json("POST", "/v1/imports", map[string]any{
		"title": "[Dữ liệu mẫu] ETS 2023", "auto_ai": false,
		"files": []map[string]any{{"path": "Đề ETS 2023/Test 3/ĐỀ.pdf", "key": "uploads/2026/12/abc.pdf", "size": 10}},
	}, 201, &b)
	return b
}

func insertDraft(t *testing.T, a *App, bookID int64, testNo int, status, draft, flags string) int64 {
	t.Helper()
	var id int64
	err := a.Pool.QueryRow(context.Background(),
		`INSERT INTO import_drafts (book_id, test_no, status, draft, flags) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
		bookID, testNo, status, draft, flags).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

// examJSON is a small draft; with correct=false its first question has no right answer.
func examJSON(correct bool) string {
	e := map[string]any{"exam": map[string]any{
		"title": "[Dữ liệu mẫu] ETS 2023 – Test 1", "skill": "TOEIC", "level": "Trung cấp", "minutes": 120,
		"cover": "blue", "visibility": "members",
		"sections": []map[string]any{
			{"part": 1, "questions": []map[string]any{{"prompt": "", "options": []map[string]any{
				{"content": "A", "is_correct": correct}, {"content": "B"}, {"content": "C"}, {"content": "D"}}}}},
			{"part": 5, "questions": []map[string]any{{"prompt": "She ___ to work.", "options": []map[string]any{
				{"content": "go"}, {"content": "goes", "is_correct": true}}}}},
		},
	}, "sources": []any{}}
	b, _ := json.Marshal(e)
	return string(b)
}

func withAI(c *config.Config) { c.AIEnabled = true }

// Without OPENAI_API_KEY nothing can read the book: uploading and every AI action are refused.
func TestImportNeedsAI(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	s, out := teacher.do("POST", "/v1/imports", map[string]any{
		"title": "[Dữ liệu mẫu] ETS", "files": []map[string]any{{"path": "Test 3/ĐỀ.pdf", "key": "uploads/2026/12/abc.pdf", "size": 10}},
	})
	if s != 409 || !strings.Contains(string(out), "OPENAI_API_KEY") {
		t.Fatalf("create without key: %d %s, want 409", s, out)
	}
	var list struct {
		AIEnabled bool `json:"ai_enabled"`
	}
	teacher.json("GET", "/v1/imports", nil, 200, &list)
	if list.AIEnabled {
		t.Fatal("ai_enabled without key")
	}
	var book int64
	if err := a.Pool.QueryRow(context.Background(), `INSERT INTO import_books (title, files) VALUES ('[Dữ liệu mẫu]', '[]') RETURNING id`).Scan(&book); err != nil {
		t.Fatal(err)
	}
	d := insertDraft(t, a, book, 3, "ready", `{"exam":{"title":"T"},"sources":[]}`, "[]")
	if s, out := teacher.do("POST", fmt.Sprintf("/v1/import-drafts/%d/ai", d), map[string]string{"action": "fix"}); s != 409 {
		t.Fatalf("AI action without key: %d %s, want 409", s, out)
	}
}

func TestImportAPI(t *testing.T) {
	a, srv := setup(t, withAI)
	teacher := teacherClient(t, a, srv.URL)

	guest := newClient(t, srv.URL, false)
	if s, _ := guest.do("GET", "/v1/imports", nil); s != 401 {
		t.Fatalf("guest: %d, want 401", s)
	}
	student := newClient(t, srv.URL, false)
	student.json("POST", "/v1/auth/register", map[string]string{"email": "hv@example.com", "name": "HV", "password": "student-pass"}, 201, nil)
	if s, _ := student.do("GET", "/v1/imports", nil); s != 403 {
		t.Fatalf("student: %d, want 403", s)
	}
	if s, _ := student.do("GET", "/v1/import-drafts/1", nil); s != 403 {
		t.Fatalf("student draft: %d, want 403", s)
	}

	book := createBook(t, teacher)
	if book.Status != "queued" {
		t.Fatalf("new book status %q", book.Status)
	}
	if s, _ := teacher.do("POST", "/v1/imports", map[string]any{
		"title": "x", "files": []map[string]any{{"path": "a.pdf", "key": "../etc/passwd", "size": 1}},
	}); s != 422 {
		t.Fatalf("bad key: %d, want 422", s)
	}

	if book.Kind != "book" {
		t.Fatalf("default kind %q, want book", book.Kind)
	}
	if s, _ := teacher.do("POST", "/v1/imports", map[string]any{
		"title": "x", "kind": "writing", "files": []map[string]any{{"path": "a.pdf", "key": "uploads/a.pdf", "size": 1}},
	}); s != 422 {
		t.Fatalf("bad kind: %d, want 422", s)
	}

	var list struct {
		AIEnabled bool `json:"ai_enabled"`
		Books     []importBook
	}
	teacher.json("GET", "/v1/imports", nil, 200, &list)
	if !list.AIEnabled || len(list.Books) != 1 {
		t.Fatalf("list: %+v", list)
	}
	var half importBook
	teacher.json("POST", "/v1/imports", map[string]any{
		"title": "[Dữ liệu mẫu] LC", "kind": "listening",
		"files": []map[string]any{{"path": "a.pdf", "key": "uploads/a.pdf", "size": 1}, {"path": "a.mp3", "key": "uploads/a.mp3", "size": 1}},
	}, 201, &half)
	if half.Kind != "listening" {
		t.Fatalf("kind %q, want listening", half.Kind)
	}

	d := insertDraft(t, a, book.ID, 3, "ready", `{"exam":{"title":"T"},"sources":[]}`, `[{"path":"sections[0]","kind":"low_conf","message":"x"}]`)
	teacher.json("GET", fmt.Sprintf("/v1/imports/%d", book.ID), nil, 200, &book)
	if len(book.Drafts) != 1 || book.Drafts[0].TestNo != 3 || book.Drafts[0].FlagCount != 1 {
		t.Fatalf("book drafts: %+v", book.Drafts)
	}
	draftPath := fmt.Sprintf("/v1/import-drafts/%d", d)
	var got struct {
		Draft json.RawMessage
		Flags []map[string]string
	}
	teacher.json("GET", draftPath, nil, 200, &got)
	if !strings.Contains(string(got.Draft), `"title"`) || len(got.Flags) != 1 {
		t.Fatalf("draft: %s %+v", got.Draft, got.Flags)
	}

	// Saving clears the flags the teacher resolved.
	teacher.json("PUT", draftPath, map[string]any{"draft": map[string]any{"exam": map[string]any{"title": "T2"}, "sources": []any{}}, "flags": []any{}}, 200, &got)
	if len(got.Flags) != 0 || !strings.Contains(string(got.Draft), "T2") {
		t.Fatalf("after save: %s %+v", got.Draft, got.Flags)
	}

	// A draft the worker is busy with cannot be edited or re-queued.
	if _, err := a.Pool.Exec(context.Background(), `UPDATE import_drafts SET status = 'running' WHERE id = $1`, d); err != nil {
		t.Fatal(err)
	}
	if s, _ := teacher.do("PUT", draftPath, map[string]any{"draft": map[string]any{"exam": map[string]any{}}, "flags": []any{}}); s != 409 {
		t.Fatalf("save while running: %d, want 409", s)
	}
	if s, _ := teacher.do("POST", draftPath+"/retry", nil); s != 409 {
		t.Fatalf("retry while running: %d, want 409", s)
	}
	if _, err := a.Pool.Exec(context.Background(), `UPDATE import_drafts SET status = 'failed' WHERE id = $1`, d); err != nil {
		t.Fatal(err)
	}
	var retried struct{ Status string }
	teacher.json("POST", draftPath+"/retry", nil, 200, &retried)
	if retried.Status != "queued" {
		t.Fatalf("retry status %q", retried.Status)
	}
	if s, _ := teacher.do("GET", "/v1/import-drafts/999999", nil); s != 404 {
		t.Fatalf("missing draft: %d, want 404", s)
	}
}

func TestImportPublish(t *testing.T) {
	a, srv := setup(t, withAI)
	teacher := teacherClient(t, a, srv.URL)
	book := createBook(t, teacher)

	good := insertDraft(t, a, book.ID, 1, "ready", examJSON(true), "[]")
	bad := insertDraft(t, a, book.ID, 2, "ready", examJSON(false), "[]")
	flagged := insertDraft(t, a, book.ID, 3, "ready", examJSON(true), `[{"path":"sections[0]","kind":"low_conf","message":"x"}]`)

	s, out := teacher.do("POST", fmt.Sprintf("/v1/import-drafts/%d/publish", bad), nil)
	if s != 422 || !strings.Contains(string(out), "cần đúng 1 đáp án đúng.") {
		t.Fatalf("publish bad: %d %s", s, out)
	}

	var clean struct{ Published []int64 }
	teacher.json("POST", fmt.Sprintf("/v1/imports/%d/publish-clean", book.ID), nil, 200, &clean)
	if len(clean.Published) != 1 || clean.Published[0] != good {
		t.Fatalf("publish-clean: %+v (good=%d flagged=%d)", clean.Published, good, flagged)
	}
	teacher.json("GET", fmt.Sprintf("/v1/imports/%d", book.ID), nil, 200, &book)
	var examID int64
	for _, d := range book.Drafts {
		if d.ID == good {
			if d.Status != "published" || d.ExamID == nil {
				t.Fatalf("good draft after publish: %+v", d)
			}
			examID = *d.ExamID
		}
	}
	var exam struct{ Visibility string }
	teacher.json("GET", fmt.Sprintf("/v1/manage/exams/%d", examID), nil, 200, &exam)
	if exam.Visibility != "members" {
		t.Fatalf("published exam visibility %q", exam.Visibility)
	}

	if s, _ := teacher.do("POST", fmt.Sprintf("/v1/import-drafts/%d/publish", good), nil); s != 409 {
		t.Fatalf("re-publish: %d, want 409", s)
	}
	// The teacher reviewed the flagged draft and publishes it explicitly.
	var full struct{ ID int64 }
	teacher.json("POST", fmt.Sprintf("/v1/import-drafts/%d/publish", flagged), nil, 201, &full)
	if full.ID == 0 || full.ID == examID {
		t.Fatalf("flagged publish created exam %d", full.ID)
	}
}

// A book uploaded by mistake goes away with its drafts; an exam already published from it stays.
func TestDeleteImport(t *testing.T) {
	a, srv := setup(t, withAI)
	teacher := teacherClient(t, a, srv.URL)
	book, other := createBook(t, teacher), createBook(t, teacher)
	done := insertDraft(t, a, book.ID, 1, "ready", examJSON(true), "[]")
	running := insertDraft(t, a, book.ID, 2, "running", "null", "[]")
	var full struct{ ID int64 }
	teacher.json("POST", fmt.Sprintf("/v1/import-drafts/%d/publish", done), nil, 201, &full)

	path := fmt.Sprintf("/v1/imports/%d", book.ID)
	if s, _ := newClient(t, srv.URL, false).do("DELETE", path, nil); s != 401 {
		t.Fatalf("guest delete: %d, want 401", s)
	}
	student := newClient(t, srv.URL, false)
	student.json("POST", "/v1/auth/register", map[string]string{"email": "hv1@example.com", "name": "Học viên 1", "password": "student-pass"}, 201, nil)
	if s, _ := student.do("DELETE", path, nil); s != 403 {
		t.Fatalf("student delete: %d, want 403", s)
	}

	teacher.json("DELETE", path, nil, 204, nil)
	for _, gone := range []string{path, fmt.Sprintf("/v1/import-drafts/%d", running)} {
		if s, _ := teacher.do("GET", gone, nil); s != 404 {
			t.Errorf("GET %s after delete: %d, want 404", gone, s)
		}
	}
	if s, _ := teacher.do("DELETE", path, nil); s != 404 {
		t.Errorf("second delete: %d, want 404", s)
	}
	teacher.json("GET", fmt.Sprintf("/v1/manage/exams/%d", full.ID), nil, 200, nil)
	teacher.json("GET", fmt.Sprintf("/v1/imports/%d", other.ID), nil, 200, nil)
}

// Drafts read before questions carried their number have it only in sources.
func TestPublishFillsNumbers(t *testing.T) {
	a, srv := setup(t, withAI)
	teacher := teacherClient(t, a, srv.URL)
	book := createBook(t, teacher)

	publish := func(testNo int, questions, sources []map[string]any) []int32 {
		t.Helper()
		b, _ := json.Marshal(map[string]any{"exam": map[string]any{
			"title": "[Dữ liệu mẫu] ETS", "skill": "TOEIC", "level": "Trung cấp", "minutes": 75,
			"sections": []map[string]any{{"part": 5, "questions": questions}},
		}, "sources": sources})
		id := insertDraft(t, a, book.ID, testNo, "ready", string(b), "[]")
		var exam numberedExam
		teacher.json("POST", fmt.Sprintf("/v1/import-drafts/%d/publish", id), nil, 201, &exam)
		return exam.numbers()
	}
	source := func(question, number int) map[string]any {
		s := map[string]any{"section": 0, "question": question, "kind": "question", "page_key": "p", "box": []int{0, 0, 1, 1}}
		if number > 0 {
			s["number"] = number
		}
		return s
	}
	two := []map[string]any{choice("a", 0), choice("b", 0)}
	photo := map[string]any{"section": 0, "question": nil, "kind": "photo", "page_key": "p", "box": []int{0, 0, 1, 1}}
	for i, tc := range []struct {
		name      string
		questions []map[string]any
		sources   []map[string]any
		want      []int32
	}{
		{"filled from sources", two, []map[string]any{photo, source(0, 131), source(1, 132)}, []int32{131, 132}},
		{"own number wins", []map[string]any{choice("a", 140), choice("b", 0)}, []map[string]any{source(0, 131), source(1, 141)}, []int32{140, 141}},
		{"sources without numbers", two, []map[string]any{source(0, 0), source(1, 0)}, []int32{0, 0}},
		{"incomplete sources keep positions", two, []map[string]any{source(0, 131)}, []int32{0, 0}},
	} {
		if got := publish(i+1, tc.questions, tc.sources); !slices.Equal(got, tc.want) {
			t.Errorf("%s: numbers = %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestImportDraftGuards(t *testing.T) {
	a, srv := setup(t, withAI)
	teacher := teacherClient(t, a, srv.URL)
	book := createBook(t, teacher)
	draft := `{"exam":{"title":"T","sections":[{"part":1,"image_urls":["x"],"questions":[]}]},` +
		`"sources":[{"section":0,"question":null,"image":0,"kind":"photo","page_key":"uploads/2026/12/a.jpg","box":[0,0,10,10]}]}`

	// The worker will overwrite a queued draft, so the teacher's edit is refused until it is ready.
	for _, status := range []string{"queued", "ai_queued"} {
		d := insertDraft(t, a, book.ID, 4, status, draft, "[]")
		path := fmt.Sprintf("/v1/import-drafts/%d", d)
		if s, _ := teacher.do("PUT", path, map[string]any{"draft": map[string]any{"exam": map[string]any{}}, "flags": []any{}}); s != 409 {
			t.Fatalf("save while %s: %d, want 409", status, s)
		}
		if _, err := a.Pool.Exec(context.Background(), `DELETE FROM import_drafts WHERE id = $1`, d); err != nil {
			t.Fatal(err)
		}
	}

	d := insertDraft(t, a, book.ID, 4, "ready", draft, "[]")
	var got struct {
		PageBaseURL string `json:"page_base_url"`
		AIEnabled   *bool  `json:"ai_enabled"`
	}
	teacher.json("GET", fmt.Sprintf("/v1/import-drafts/%d", d), nil, 200, &got)
	if !strings.HasSuffix(got.PageBaseURL, "/") || got.AIEnabled == nil || !*got.AIEnabled {
		t.Fatalf("draft page_base_url/ai_enabled: %+v", got)
	}
	recrop := fmt.Sprintf("/v1/import-drafts/%d/recrop", d)
	for name, body := range map[string]map[string]any{
		"index out of range":    {"source_index": 5, "box": []int{0, 0, 10, 10}},
		"page outside imports/": {"source_index": 0, "box": []int{0, 0, 10, 10}},
	} {
		if s, out := teacher.do("POST", recrop, body); s != 422 || !strings.Contains(string(out), "source_index") {
			t.Fatalf("recrop %s: %d %s, want 422 on source_index", name, s, out)
		}
	}
}

// Drafts waiting for the old provider when 00009 is deployed must still be picked up by the new worker.
func TestMigrationRenamesGeminiStatuses(t *testing.T) {
	a, _ := setup(t)
	ctx := context.Background()
	m, err := Migrator(a.Pool)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { // the worker's queue tests use this schema next
		if _, err := m.Up(ctx); err != nil {
			t.Error(err)
		}
	})
	if _, err := m.DownTo(ctx, 8); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Pool.Exec(ctx, `
		WITH b AS (INSERT INTO import_books (title, files, auto_gemini) VALUES ('[Dữ liệu mẫu]', '[]', true) RETURNING id)
		INSERT INTO import_drafts (book_id, test_no, status, gemini_action)
		SELECT b.id, v.n, v.status, v.action FROM b, (VALUES (1, 'gemini_queued', 'fix'), (2, 'gemini_running', 'translate'), (3, 'ready', NULL)) v(n, status, action)`); err != nil {
		t.Fatal(err)
	}
	read := func(prefix string) string {
		t.Helper()
		var got string
		if err := a.Pool.QueryRow(ctx, `SELECT string_agg(d.status || ':' || coalesce(d.`+prefix+`_action, '-'), ' ' ORDER BY d.test_no) || ' ' || bool_and(b.auto_`+prefix+`)
			FROM import_drafts d JOIN import_books b ON b.id = d.book_id`).Scan(&got); err != nil {
			t.Fatal(err)
		}
		return got
	}
	if _, err := m.UpTo(ctx, 9); err != nil {
		t.Fatal(err)
	}
	if got := read("ai"); got != "ai_queued:fix ai_running:translate ready:- true" {
		t.Fatalf("after up: %s", got)
	}
	if _, err := a.Pool.Exec(ctx, `UPDATE import_drafts SET status = 'gemini_queued'`); err == nil {
		t.Fatal("the old status is still accepted")
	}
	if _, err := m.DownTo(ctx, 8); err != nil {
		t.Fatal(err)
	}
	if got := read("gemini"); got != "gemini_queued:fix gemini_running:translate ready:- true" {
		t.Fatalf("after down: %s", got)
	}
}

func TestCreateImportCustom(t *testing.T) {
	a, srv := setup(t, withAI)
	teacher := teacherClient(t, a, srv.URL)

	var book importBook
	teacher.json("POST", "/v1/imports", map[string]any{
		"title": "[Dữ liệu mẫu] Đề ngữ pháp tự soạn", "kind": "custom",
		"files": []map[string]any{{"path": "de.pdf", "key": "uploads/de.pdf", "size": 1}},
	}, 201, &book)
	teacher.json("GET", fmt.Sprintf("/v1/imports/%d", book.ID), nil, 200, &book)
	if book.Kind != "custom" {
		t.Fatalf("kind %q, want custom", book.Kind)
	}

	s, out := teacher.do("POST", "/v1/imports", map[string]any{
		"title": "x", "kind": "quiz", "files": []map[string]any{{"path": "a.pdf", "key": "uploads/a.pdf", "size": 1}},
	})
	if want := "Loại đề phải là book, reading, listening hoặc custom."; s != 422 || !strings.Contains(string(out), want) {
		t.Fatalf("bad kind: %d %s, want 422 %q", s, out, want)
	}
}
