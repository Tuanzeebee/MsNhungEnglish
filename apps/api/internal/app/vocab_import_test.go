package app

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"msnhung/api/internal/config"
)

const vocabFileKey = "uploads/2026/12/0123456789abcdef01234567.pdf"

type vocabImport struct {
	ID        int64   `json:"id"`
	FileName  string  `json:"file_name"`
	Status    string  `json:"status"`
	Done      int     `json:"done"`
	Total     int     `json:"total"`
	WordCount int     `json:"word_count"`
	Error     *string `json:"error"`
}

func TestVocabImports(t *testing.T) {
	a, srv := setup(t, withAI, func(c *config.Config) { // presigning contacts nothing, but wants a bucket and a key
		c.S3.Bucket, c.S3.AccessKey, c.S3.SecretKey = "test", "test", "test"
	})
	teacher := teacherClient(t, a, srv.URL)
	const path = "/v1/manage/vocab-imports"
	body := map[string]any{"file_name": "[Dữ liệu mẫu] Unit 5.pdf", "key": vocabFileKey}

	if s, _ := newClient(t, srv.URL, false).do("GET", path, nil); s != 401 {
		t.Fatalf("guest: %d, want 401", s)
	}
	student := newClient(t, srv.URL, false)
	student.json("POST", "/v1/auth/register", map[string]string{"email": "hv@example.com", "name": "HV", "password": "student-pass"}, 201, nil)
	student.json("GET", path, nil, 403, nil)
	student.json("POST", path, body, 403, nil)

	var created vocabImport
	teacher.json("POST", path, body, 201, &created)
	if created.Status != "queued" || created.Total != 0 || created.FileName != "[Dữ liệu mẫu] Unit 5.pdf" {
		t.Fatalf("created = %+v", created)
	}
	var list struct {
		AIEnabled bool             `json:"ai_enabled"`
		Imports   []map[string]any `json:"imports"`
	}
	teacher.json("GET", path, nil, 200, &list)
	if !list.AIEnabled || len(list.Imports) != 1 || list.Imports[0]["id"] != float64(created.ID) {
		t.Fatalf("list = %+v", list)
	}
	if _, ok := list.Imports[0]["words"]; ok {
		t.Fatal("the list carries every word")
	}

	// what the worker writes comes back untouched
	const words = `[{"word":"go","meaning":"đi","family":"","part_of_speech":"v.","ipa":"/ɡəʊ/","example":"","ai":["ipa"]}]`
	if _, err := a.Pool.Exec(context.Background(),
		`UPDATE vocab_imports SET status = 'ready', done = 2, total = 2, words = $2, notes = '["Trang 2: x"]' WHERE id = $1`, created.ID, words); err != nil {
		t.Fatal(err)
	}
	one := fmt.Sprintf("%s/%d", path, created.ID)
	var got struct {
		vocabImport
		Words []struct {
			Word string   `json:"word"`
			AI   []string `json:"ai"`
		} `json:"words"`
		Notes []string `json:"notes"`
	}
	teacher.json("GET", one, nil, 200, &got)
	if got.Status != "ready" || got.Done != 2 || got.WordCount != 1 || len(got.Words) != 1 || got.Words[0].Word != "go" ||
		len(got.Words[0].AI) != 1 || len(got.Notes) != 1 || got.Notes[0] != "Trang 2: x" {
		t.Fatalf("detail = %+v", got)
	}

	student.json("GET", one, nil, 403, nil)
	student.json("DELETE", one, nil, 403, nil)
	teacher.json("DELETE", one, nil, 204, nil)
	teacher.json("GET", one, nil, 404, nil)
	teacher.json("DELETE", one, nil, 404, nil)

	for _, key := range []string{
		"", "uploads/2026/12/abc.pdf", "uploads/2026/12/0123456789abcdef01234567.zip", "../x.pdf",
		"exams/0123456789abcdef01234567.pdf", vocabFileKey + "\n",
	} {
		teacher.json("POST", path, map[string]any{"file_name": "a.pdf", "key": key}, 422, nil)
	}
	for _, name := range []string{" ", strings.Repeat("ă", 256)} {
		teacher.json("POST", path, map[string]any{"file_name": name, "key": vocabFileKey}, 422, nil)
	}
	teacher.json("POST", path, map[string]any{"file_name": strings.Repeat("ă", 255), "key": strings.Replace(vocabFileKey, ".pdf", ".docx", 1)}, 201, nil)

	var signed struct {
		Key string `json:"key"`
	}
	teacher.json("POST", "/v1/uploads/presign", map[string]string{
		"content_type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	}, 200, &signed)
	if !strings.HasSuffix(signed.Key, ".docx") {
		t.Fatalf("key = %q", signed.Key)
	}
}

// Without OPENAI_API_KEY nothing can read the file.
func TestVocabImportsNeedAI(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	s, out := teacher.do("POST", "/v1/manage/vocab-imports", map[string]any{"file_name": "a.pdf", "key": vocabFileKey})
	if s != 409 || !strings.Contains(string(out), "Chưa cài khóa AI") {
		t.Fatalf("without a key: %d %s", s, out)
	}
	_, out = teacher.do("GET", "/v1/manage/vocab-imports", nil)
	var list struct {
		AIEnabled *bool             `json:"ai_enabled"`
		Imports   []json.RawMessage `json:"imports"`
	}
	if err := json.Unmarshal(out, &list); err != nil || list.AIEnabled == nil || *list.AIEnabled || list.Imports == nil {
		t.Fatalf("list = %s (%v)", out, err)
	}
}

// The bank a file was picked in is remembered, and saving a file twice (a lost reply, two people) is refused.
func TestVocabImportSavedOnce(t *testing.T) {
	a, srv := setup(t, withAI)
	teacher := teacherClient(t, a, srv.URL)
	const imports, banks = "/v1/manage/vocab-imports", "/v1/manage/vocab-sets"
	words := []map[string]string{{"word": "go", "meaning": "đi"}}
	type made struct {
		ID    int64  `json:"id"`
		SetID *int64 `json:"set_id"`
	}
	add := func(body map[string]any) made {
		t.Helper()
		var m made
		body["file_name"], body["key"] = "a.pdf", vocabFileKey
		teacher.json("POST", imports, body, 201, &m)
		return m
	}
	var bank made
	teacher.json("POST", banks, map[string]any{"title": "[Dữ liệu mẫu] Kho", "words": words}, 201, &bank)

	file := add(map[string]any{"set_id": bank.ID})
	var got made
	teacher.json("GET", fmt.Sprintf("%s/%d", imports, file.ID), nil, 200, &got)
	if file.SetID == nil || *file.SetID != bank.ID || got.SetID == nil || *got.SetID != bank.ID {
		t.Fatalf("bank forgotten: created %+v, got %+v", file, got)
	}
	if m := add(map[string]any{}); m.SetID != nil {
		t.Fatalf("set_id = %d, want null", *m.SetID)
	}
	teacher.json("POST", imports, map[string]any{"file_name": "a.pdf", "key": vocabFileKey, "set_id": 999999}, 404, nil)

	count := func() int {
		t.Helper()
		var d struct {
			Words []any `json:"words"`
		}
		teacher.json("GET", fmt.Sprintf("%s/%d", banks, bank.ID), nil, 200, &d)
		return len(d.Words)
	}
	put := fmt.Sprintf("%s/%d/words", banks, bank.ID)
	// a save that fails keeps the file
	teacher.json("PUT", put, map[string]any{"add": words, "delete": []int64{999999}, "import_id": file.ID}, 409, nil)
	teacher.json("GET", fmt.Sprintf("%s/%d", imports, file.ID), nil, 200, nil)

	teacher.json("PUT", put, map[string]any{"add": words, "import_id": file.ID}, 200, nil)
	teacher.json("GET", fmt.Sprintf("%s/%d", imports, file.ID), nil, 404, nil)
	s, out := teacher.do("PUT", put, map[string]any{"add": words, "import_id": file.ID})
	if s != 409 || !strings.Contains(string(out), "đã được lưu") || count() != 2 {
		t.Fatalf("saved again: %d %s, %d words", s, out, count())
	}

	file = add(map[string]any{})
	body := map[string]any{"title": "[Dữ liệu mẫu] Kho mới", "words": words, "import_id": file.ID}
	teacher.json("POST", banks, body, 201, nil)
	teacher.json("POST", banks, body, 409, nil)
	var all []map[string]any
	teacher.json("GET", banks, nil, 200, &all)
	n := 0
	for _, d := range all {
		if d["title"] == "[Dữ liệu mẫu] Kho mới" {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("%d new banks, want 1", n)
	}

	// deleting the bank only forgets the choice
	file = add(map[string]any{"set_id": bank.ID})
	teacher.json("DELETE", fmt.Sprintf("%s/%d", banks, bank.ID), nil, 204, nil)
	got = made{}
	teacher.json("GET", fmt.Sprintf("%s/%d", imports, file.ID), nil, 200, &got)
	if got.SetID != nil {
		t.Fatalf("set_id = %d after the bank was deleted", *got.SetID)
	}
}
