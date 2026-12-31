package app

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/class"
	"msnhung/api/internal/vocab"
)

type deckSummary struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
	Level      string `json:"level"`
	Public     bool   `json:"public"`
	WordCount  int    `json:"word_count"`
	ClassCount int    `json:"class_count"`
}

func findDeck(decks []deckSummary, id int64) *deckSummary {
	for i := range decks {
		if decks[i].ID == id {
			return &decks[i]
		}
	}
	return nil
}

// sampleWords builds n words "word1".."wordN".
func sampleWords(n int) []map[string]string {
	out := make([]map[string]string, n)
	for i := range out {
		out[i] = map[string]string{"word": fmt.Sprintf("word%d", i+1), "meaning": fmt.Sprintf("nghĩa %d", i+1), "family": "họ"}
	}
	return out
}

func TestVocabDecks(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "decks@example.com", "Học viên")

	var parsed struct {
		Words  []map[string]string `json:"words"`
		Errors []struct {
			Row     int    `json:"row"`
			Message string `json:"message"`
		} `json:"errors"`
	}
	teacher.json("POST", "/v1/manage/vocab-sets/parse", map[string]string{"text": "STT\tTừ\tNghĩa\n1\tlocal\tđịa phương\n2\tcase\t"}, 200, &parsed)
	if len(parsed.Words) != 2 || parsed.Words[0]["word"] != "local" || parsed.Words[1]["word"] != "case" || len(parsed.Errors) != 0 {
		t.Fatalf("parse = %+v", parsed)
	}

	// A paste of MaxRows long rows (~2 MB) must reach the parser, not stop at the request size cap.
	var big strings.Builder
	example := strings.Repeat("Một câu ví dụ khá dài. ", 12)
	for i := 1; i <= vocab.MaxRows; i++ {
		fmt.Fprintf(&big, "%d\tword%d\tnghĩa của từ số %d\t\tn.\t/wɜːd/\t%s\n", i, i, i, example)
	}
	var bigParsed struct {
		Words []map[string]string `json:"words"`
	}
	teacher.json("POST", "/v1/manage/vocab-sets/parse", map[string]string{"text": big.String()}, 200, &bigParsed)
	if len(bigParsed.Words) != vocab.MaxRows {
		t.Fatalf("big paste parsed %d words, want %d", len(bigParsed.Words), vocab.MaxRows)
	}

	var created struct {
		ID int64 `json:"id"`
	}
	teacher.json("POST", "/v1/manage/vocab-sets", map[string]any{"title": "[Dữ liệu mẫu] 1200 từ", "words": sampleWords(2)}, 201, &created)

	var decks []deckSummary
	teacher.json("GET", "/v1/manage/vocab-sets", nil, 200, &decks)
	d := findDeck(decks, created.ID)
	if d == nil || d.WordCount != 2 || d.Public || d.Title != "[Dữ liệu mẫu] 1200 từ" {
		t.Fatalf("deck = %+v", d)
	}

	var public []struct {
		ID int64 `json:"id"`
	}
	newClient(t, srv.URL, false).json("GET", "/v1/vocab-sets", nil, 200, &public)
	for _, p := range public {
		if p.ID == created.ID {
			t.Fatal("a class word bank is listed on the public vocab page")
		}
	}

	var appended struct {
		WordCount int `json:"word_count"`
	}
	teacher.json("PUT", fmt.Sprintf("/v1/manage/vocab-sets/%d/words", created.ID), map[string]any{"add": sampleWords(1)}, 200, &appended)
	if appended.WordCount != 3 {
		t.Fatalf("word_count after append = %d, want 3", appended.WordCount)
	}

	if status, _ := student.do("GET", "/v1/manage/vocab-sets", nil); status != 403 {
		t.Fatalf("student listing word banks: status %d, want 403", status)
	}
	teacher.json("POST", "/v1/manage/vocab-sets", map[string]any{"title": " ", "words": sampleWords(1)}, 422, nil)
	teacher.json("POST", "/v1/manage/vocab-sets", map[string]any{"title": "Kho", "words": []any{}}, 422, nil)
	teacher.json("POST", "/v1/manage/vocab-sets", map[string]any{"title": "Kho", "words": []map[string]string{{"word": "x", "meaning": ""}}}, 422, nil)

	teacher.json("DELETE", fmt.Sprintf("/v1/manage/vocab-sets/%d", created.ID), nil, 204, nil)
	teacher.json("GET", "/v1/manage/vocab-sets", nil, 200, &decks)
	if findDeck(decks, created.ID) != nil {
		t.Fatal("deleted word bank is still listed")
	}
	teacher.json("PUT", fmt.Sprintf("/v1/manage/vocab-sets/%d/words", created.ID), map[string]any{"add": sampleWords(1)}, 404, nil)
}

// createDeck makes a teacher word bank of n words and returns its id.
func createDeck(t *testing.T, teacher *client, n int) int64 {
	t.Helper()
	var created struct {
		ID int64 `json:"id"`
	}
	teacher.json("POST", "/v1/manage/vocab-sets", map[string]any{"title": "[Dữ liệu mẫu] Kho thử", "words": sampleWords(n)}, 201, &created)
	return created.ID
}

type classSummary struct {
	ID           int64       `json:"id"`
	Name         string      `json:"name"`
	BatchSize    int         `json:"batch_size"`
	VocabSets    []classDeck `json:"vocab_sets"`
	CurrentSetID *int64      `json:"current_set_id"`
	MemberCount  int         `json:"member_count"`
	Visit        bool        `json:"visit"`
}

type classDeck struct {
	ID        int64  `json:"id"`
	Title     string `json:"title"`
	Level     string `json:"level"`
	WordCount int    `json:"word_count"`
	Progress  int    `json:"progress"`
}

// marks is the progress of each bank, in the class's order.
func (c classSummary) marks() []int {
	out := make([]int, len(c.VocabSets))
	for i, d := range c.VocabSets {
		out[i] = d.Progress
	}
	return out
}

// current is current_set_id, 0 for none.
func (c classSummary) current() int64 {
	if c.CurrentSetID == nil {
		return 0
	}
	return *c.CurrentSetID
}

type classDetail struct {
	classSummary
	Members []struct {
		ID    int64  `json:"id"`
		Name  string `json:"name"`
		Email string `json:"email"`
	} `json:"members"`
	Sessions []struct {
		ID         int64  `json:"id"`
		VocabSetID *int64 `json:"vocab_set_id"`
		From       int    `json:"from"`
		To         int    `json:"to"`
		Kind       string `json:"kind"`
	} `json:"sessions"`
}

// createClass makes a class on a fresh word bank of n words.
func createClass(t *testing.T, teacher *client, n int) classSummary {
	t.Helper()
	var c classSummary
	teacher.json("POST", "/v1/manage/classes", map[string]any{"name": "[Dữ liệu mẫu] T2-T4-T6 18h", "vocab_set_ids": []int64{createDeck(t, teacher, n)}}, 201, &c)
	return c
}

func userID(t *testing.T, c *client) int64 {
	t.Helper()
	var me struct {
		ID int64 `json:"id"`
	}
	c.json("GET", "/v1/me", nil, 200, &me)
	return me.ID
}

func TestClasses(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "lop-a@example.com", "Học sinh A")
	sid, tid := userID(t, student), userID(t, teacher)

	c := createClass(t, teacher, 45)
	if c.BatchSize != 20 || c.MemberCount != 0 || len(c.VocabSets) != 1 || c.VocabSets[0].WordCount != 45 || c.VocabSets[0].Progress != 0 || c.VocabSets[0].Title != "[Dữ liệu mẫu] Kho thử" {
		t.Fatalf("created class = %+v", c)
	}
	deck := c.VocabSets[0].ID
	teacher.json("POST", "/v1/manage/classes", map[string]any{"name": " ", "vocab_set_ids": []int64{deck}}, 422, nil)
	teacher.json("POST", "/v1/manage/classes", map[string]any{"name": "Lớp", "vocab_set_ids": []int64{deck}, "batch_size": 201}, 422, nil)
	teacher.json("POST", "/v1/manage/classes", map[string]any{"name": "Lớp", "vocab_set_ids": []int64{deck, 999999}}, 422, nil)

	member := fmt.Sprintf("/v1/manage/classes/%d/members/%d", c.ID, sid)
	teacher.json("PUT", member, nil, 204, nil)
	teacher.json("PUT", member, nil, 204, nil)
	var d classDetail
	teacher.json("GET", fmt.Sprintf("/v1/manage/classes/%d", c.ID), nil, 200, &d)
	if d.MemberCount != 1 || len(d.Members) != 1 || d.Members[0].Email != "lop-a@example.com" {
		t.Fatalf("after adding twice: %+v", d)
	}
	teacher.json("PUT", fmt.Sprintf("/v1/manage/classes/%d/members/%d", c.ID, tid), nil, 422, nil)

	var hits studentPage
	teacher.json("GET", "/v1/manage/students?q=LOP-A", nil, 200, &hits)
	if len(hits.Items) != 1 || hits.Items[0].Email != "lop-a@example.com" || len(hits.Items[0].Classes) != 1 || hits.Items[0].Classes[0].ID != c.ID {
		t.Fatalf("student search = %+v", hits)
	}
	hits = studentPage{}
	teacher.json("GET", "/v1/manage/students?q=teacher", nil, 200, &hits)
	if len(hits.Items) != 0 {
		t.Fatalf("teacher found by student search: %+v", hits)
	}

	path := fmt.Sprintf("/v1/manage/classes/%d", c.ID)
	mark := fmt.Sprintf("%s/vocab-sets/%d", path, deck)
	teacher.json("PUT", mark, map[string]any{"progress": 46}, 422, nil)
	teacher.json("PUT", mark, map[string]any{"progress": -1}, 422, nil)
	teacher.json("PUT", mark, map[string]any{"progress": 30}, 200, nil)
	teacher.json("PUT", path+"/vocab-sets/999999", map[string]any{"progress": 1}, 404, nil)
	student.json("PUT", mark, map[string]any{"progress": 1}, 403, nil)
	var updated classSummary
	teacher.json("PUT", path, map[string]any{"name": "Lớp mới", "batch_size": 25}, 200, &updated)
	if updated.Name != "Lớp mới" || updated.BatchSize != 25 || !slices.Equal(updated.marks(), []int{30}) {
		t.Fatalf("updated = %+v", updated)
	}
	teacher.json("PUT", path, map[string]any{"name": "Lớp mới", "batch_size": 25, "vocab_set_ids": make([]int64, 201)}, 422, nil)

	teacher.json("DELETE", fmt.Sprintf("/v1/manage/vocab-sets/%d", deck), nil, 409, nil)
	if status, _ := student.do("GET", "/v1/manage/classes", nil); status != 403 {
		t.Fatalf("student listing classes: status %d, want 403", status)
	}

	teacher.json("DELETE", member, nil, 204, nil)
	var list []classSummary
	teacher.json("GET", "/v1/manage/classes", nil, 200, &list)
	if len(list) != 1 || list[0].MemberCount != 0 {
		t.Fatalf("class list = %+v", list)
	}
	teacher.json("DELETE", path, nil, 204, nil)
	teacher.json("GET", path, nil, 404, nil)
}

func TestClassSessions(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "buoi@example.com", "Học sinh")
	c := createClass(t, teacher, 45)
	sessions := fmt.Sprintf("/v1/manage/classes/%d/sessions", c.ID)
	deck := c.VocabSets[0].ID

	end := func(from, to int, kind string, wantStatus, wantProgress int) {
		t.Helper()
		var got classSummary
		teacher.json("POST", sessions, map[string]any{"vocab_set_id": deck, "from": from, "to": to, "kind": kind}, wantStatus, &got)
		if wantStatus == 201 && !slices.Equal(got.marks(), []int{wantProgress}) {
			t.Fatalf("after %s %d-%d: progress %v, want %d", kind, from, to, got.marks(), wantProgress)
		}
	}
	end(1, 20, "normal", 201, 20)
	end(1, 20, "normal", 201, 20) // pressed twice: no double move
	end(21, 40, "normal", 201, 40)
	end(1, 20, "makeup", 201, 40) // a makeup check never moves the progress
	end(41, 45, "normal", 201, 45)
	end(41, 46, "normal", 422, 0)
	end(0, 5, "normal", 422, 0)
	end(10, 5, "makeup", 422, 0)
	end(1, 5, "x", 422, 0)
	if _, body := teacher.do("POST", sessions, map[string]any{"vocab_set_id": deck, "from": 1, "to": 5, "kind": "x"}); !strings.Contains(string(body), `"kind"`) {
		t.Fatalf("bad kind: %s, want a kind detail", body)
	}

	var fixed classSummary
	teacher.json("PUT", fmt.Sprintf("/v1/manage/classes/%d/vocab-sets/%d", c.ID, deck), map[string]any{"progress": 20}, 200, &fixed)
	if !slices.Equal(fixed.marks(), []int{20}) {
		t.Fatalf("progress set by hand = %v, want 20", fixed.marks())
	}
	end(22, 40, "normal", 422, 0) // a normal check may not skip words past the mark (word 21 here); "Sửa mốc" does that

	var d classDetail
	teacher.json("GET", fmt.Sprintf("/v1/manage/classes/%d", c.ID), nil, 200, &d)
	if len(d.Sessions) != 4 { // "end" pressed twice for 1–20 is recorded once
		t.Fatalf("sessions = %+v, want 4", d.Sessions)
	}
	if s := d.Sessions[3]; s.From != 1 || s.To != 20 || s.Kind != "normal" {
		t.Fatalf("oldest session = %+v", s)
	}
	if s := d.Sessions[0]; s.From != 41 || s.To != 45 || s.Kind != "normal" {
		t.Fatalf("newest session = %+v", s)
	}
	if s := d.Sessions[1]; s.From != 1 || s.To != 20 || s.Kind != "makeup" {
		t.Fatalf("second newest session = %+v", s)
	}
	if status, _ := student.do("POST", sessions, map[string]any{"vocab_set_id": deck, "from": 1, "to": 20, "kind": "normal"}); status != 403 {
		t.Fatalf("student ending a check: status %d, want 403", status)
	}
	teacher.json("POST", "/v1/manage/classes/999999/sessions", map[string]any{"vocab_set_id": deck, "from": 1, "to": 2, "kind": "normal"}, 404, nil)
}

func TestClassAccess(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	memberA := registerStudent(t, srv.URL, "xem-a@example.com", "Học sinh A")
	outsider := registerStudent(t, srv.URL, "xem-b@example.com", "Học sinh B")
	c := createClass(t, teacher, 45)
	view := fmt.Sprintf("/v1/classes/%d", c.ID)
	teacher.json("PUT", fmt.Sprintf("/v1/manage/classes/%d/members/%d", c.ID, userID(t, memberA)), nil, 204, nil)

	var mine []classSummary
	memberA.json("GET", "/v1/me/classes", nil, 200, &mine)
	if len(mine) != 1 || mine[0].ID != c.ID || mine[0].VocabSets[0].WordCount != 45 {
		t.Fatalf("my classes = %+v", mine)
	}
	type classView struct {
		classSummary
		Words []struct {
			Word   string `json:"word"`
			Family string `json:"family"`
		} `json:"words"`
	}
	var v classView
	memberA.json("GET", view, nil, 200, &v)
	if len(v.VocabSets) != 1 || v.current() != v.VocabSets[0].ID {
		t.Fatalf("class view = %+v", v)
	}
	words := fmt.Sprintf("%s/vocab-sets/%d", view, v.VocabSets[0].ID)
	memberA.json("GET", words, nil, 200, &v)
	if len(v.Words) != 45 || v.Words[0].Word != "word1" || v.Words[44].Word != "word45" || v.Words[0].Family != "họ" || v.BatchSize != 20 {
		t.Fatalf("class view = %+v", v)
	}

	outsider.json("GET", "/v1/me/classes", nil, 200, &mine)
	if len(mine) != 0 {
		t.Fatalf("outsider's classes = %+v", mine)
	}
	outsider.json("GET", view, nil, 404, nil)
	outsider.json("GET", words, nil, 404, nil)
	// A bank the class does not study stays closed, to its students and to anyone guessing ids.
	memberA.json("GET", fmt.Sprintf("%s/vocab-sets/%d", view, createDeck(t, teacher, 3)), nil, 404, nil)
	teacher.json("GET", words, nil, 200, nil)
	newClient(t, srv.URL, false).json("GET", words, nil, 401, nil)
	teacher.json("GET", view, nil, 200, nil)
	newClient(t, srv.URL, false).json("GET", view, nil, 401, nil)

	teacher.json("DELETE", fmt.Sprintf("/v1/manage/classes/%d/members/%d", c.ID, userID(t, memberA)), nil, 204, nil)
	memberA.json("GET", view, nil, 404, nil)
}

type classRequest struct {
	ID          int64   `json:"id"`
	Kind        string  `json:"kind"`
	Status      string  `json:"status"`
	Reply       string  `json:"reply"`
	VisitDate   *string `json:"visit_date"`
	ToClassName string  `json:"to_class_name"`
	UserName    string  `json:"user_name"`
}

func TestClassRequests(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "ghep@example.com", "Học sinh ghép")
	sid := userID(t, student)
	from, to := createClass(t, teacher, 30), createClass(t, teacher, 30)
	teacher.json("PUT", fmt.Sprintf("/v1/manage/classes/%d/members/%d", from.ID, sid), nil, 204, nil)

	var dir []struct {
		ID   int64  `json:"id"`
		Name string `json:"name"`
	}
	student.json("GET", "/v1/class-directory", nil, 200, &dir)
	if len(dir) != 2 {
		t.Fatalf("class directory = %+v", dir)
	}

	today := time.Now().In(time.FixedZone("ICT", 7*3600))
	day := func(d time.Time) string { return d.Format("2006-01-02") }
	visit := map[string]any{"to_class_id": to.ID, "from_class_id": from.ID, "kind": "visit", "message": "Em bận tối thứ 4 ạ"}

	visit["visit_date"] = day(today.AddDate(0, 0, -1))
	student.json("POST", "/v1/me/class-requests", visit, 422, nil)
	visit["visit_date"] = day(today.AddDate(1, 0, 1)) // more than a year ahead
	student.json("POST", "/v1/me/class-requests", visit, 422, nil)
	delete(visit, "visit_date")
	student.json("POST", "/v1/me/class-requests", visit, 422, nil)
	visit["visit_date"] = day(today)
	var req classRequest
	student.json("POST", "/v1/me/class-requests", visit, 201, &req)
	if req.Status != "pending" || req.VisitDate == nil || *req.VisitDate != day(today) {
		t.Fatalf("created request = %+v", req)
	}
	student.json("POST", "/v1/me/class-requests", visit, 409, nil)
	teacher.json("POST", "/v1/me/class-requests", visit, 403, nil)
	student.json("POST", "/v1/me/class-requests", map[string]any{"to_class_id": to.ID, "from_class_id": to.ID, "kind": "transfer"}, 422, nil)

	if status, _ := student.do("GET", "/v1/manage/class-requests", nil); status != 403 {
		t.Fatalf("student listing requests: status %d, want 403", status)
	}
	var pending []classRequest
	teacher.json("GET", "/v1/manage/class-requests?status=pending", nil, 200, &pending)
	if len(pending) != 1 || pending[0].UserName != "Học sinh ghép" || pending[0].ToClassName != to.Name {
		t.Fatalf("pending = %+v", pending)
	}
	// Approved too late (the visit day is over): refused, the request stays pending.
	if _, err := a.Classes.Decide(context.Background(), req.ID, true, "", class.Today().AddDate(0, 0, 1)); !errors.Is(err, class.ErrVisitPassed) {
		t.Fatalf("approving a past visit: err %v, want ErrVisitPassed", err)
	}
	teacher.json("POST", fmt.Sprintf("/v1/manage/class-requests/%d/approve", req.ID), map[string]string{"reply": "Ok em"}, 200, nil)
	teacher.json("POST", fmt.Sprintf("/v1/manage/class-requests/%d/reject", req.ID), map[string]string{"reply": ""}, 409, nil)

	var mine []classSummary
	student.json("GET", "/v1/me/classes", nil, 200, &mine)
	if len(mine) != 2 {
		t.Fatalf("classes on the visit day = %+v, want the own class and the visited one", mine)
	}
	for _, c := range mine {
		if c.Visit != (c.ID == to.ID) {
			t.Fatalf("class %d visit = %v, want true only for the visited class", c.ID, c.Visit)
		}
	}
	student.json("GET", fmt.Sprintf("/v1/classes/%d", to.ID), nil, 200, nil)
	if _, err := a.Classes.View(context.Background(), to.ID, principal.Principal{UserID: sid, Role: "student"}, class.Today().AddDate(0, 0, 1)); !errors.Is(err, class.ErrNotFound) {
		t.Fatalf("visited class the next day: err %v, want ErrNotFound", err)
	}

	var move classRequest
	student.json("POST", "/v1/me/class-requests", map[string]any{"to_class_id": to.ID, "from_class_id": from.ID, "kind": "transfer", "message": "Em xin chuyển hẳn"}, 201, &move)
	teacher.json("POST", fmt.Sprintf("/v1/manage/class-requests/%d/approve", move.ID), map[string]string{"reply": ""}, 200, nil)
	var fromDetail, toDetail classDetail
	teacher.json("GET", fmt.Sprintf("/v1/manage/classes/%d", from.ID), nil, 200, &fromDetail)
	teacher.json("GET", fmt.Sprintf("/v1/manage/classes/%d", to.ID), nil, 200, &toDetail)
	if len(fromDetail.Members) != 0 || len(toDetail.Members) != 1 || toDetail.Members[0].ID != sid {
		t.Fatalf("after transfer: from %+v, to %+v", fromDetail.Members, toDetail.Members)
	}

	var no classRequest
	student.json("POST", "/v1/me/class-requests", map[string]any{"to_class_id": from.ID, "kind": "transfer"}, 201, &no)
	var rejected classRequest
	teacher.json("POST", fmt.Sprintf("/v1/manage/class-requests/%d/reject", no.ID), map[string]string{"reply": "Lớp đó đủ người rồi em"}, 200, &rejected)
	if rejected.Status != "rejected" || rejected.Reply != "Lớp đó đủ người rồi em" {
		t.Fatalf("rejected = %+v", rejected)
	}
	var history []classRequest
	student.json("GET", "/v1/me/class-requests", nil, 200, &history)
	if len(history) != 3 || history[0].Status != "rejected" {
		t.Fatalf("my requests = %+v", history)
	}

	// "Đã xử lý" asks the server for decided requests only (not all, filtered under the 200-row limit).
	student.json("POST", "/v1/me/class-requests", map[string]any{"to_class_id": from.ID, "kind": "transfer"}, 201, nil)
	var decided []classRequest
	teacher.json("GET", "/v1/manage/class-requests?status=decided", nil, 200, &decided)
	if len(decided) != 3 {
		t.Fatalf("decided = %+v, want the 3 decided requests", decided)
	}
	for _, r := range decided {
		if r.Status == "pending" {
			t.Fatalf("decided list has a pending request: %+v", r)
		}
	}
}

// The weekly timetable: saved with the class, kept when an update leaves it out, cleared by [].
func TestClassSlots(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	type slot struct {
		Weekday int    `json:"weekday"`
		Start   string `json:"start"`
		End     string `json:"end"`
	}
	type withSlots struct {
		ID    int64  `json:"id"`
		Slots []slot `json:"slots"`
	}
	deck := createDeck(t, teacher, 10)
	in := map[string]any{"name": "Lớp có lịch", "vocab_set_ids": []int64{deck}, "slots": []slot{{6, "14:00", "15:30"}, {1, "18:00", "19:30"}}}
	want := []slot{{1, "18:00", "19:30"}, {6, "14:00", "15:30"}}

	var c withSlots
	teacher.json("POST", "/v1/manage/classes", in, 201, &c)
	if !slices.Equal(c.Slots, want) {
		t.Fatalf("created slots = %+v", c.Slots)
	}
	// Another class may use the same time.
	teacher.json("POST", "/v1/manage/classes", in, 201, nil)
	in["slots"] = []slot{{1, "18:00", "19:30"}, {1, "19:00", "20:00"}}
	teacher.json("POST", "/v1/manage/classes", in, 422, nil)

	// Its students see the timetable too.
	path := fmt.Sprintf("/v1/manage/classes/%d", c.ID)
	student := registerStudent(t, srv.URL, "lich@example.com", "Học sinh")
	teacher.json("PUT", fmt.Sprintf("%s/members/%d", path, userID(t, student)), nil, 204, nil)
	var mine []withSlots
	student.json("GET", "/v1/me/classes", nil, 200, &mine)
	if len(mine) != 1 || !slices.Equal(mine[0].Slots, want) {
		t.Fatalf("student's classes = %+v", mine)
	}

	update := map[string]any{"name": "Lớp có lịch", "batch_size": 20}
	var got withSlots
	teacher.json("PUT", path, update, 200, &got)
	if !slices.Equal(got.Slots, want) {
		t.Fatalf("an update without slots must keep them: %+v", got.Slots)
	}
	update["slots"] = []slot{{2, "18:00", "17:00"}}
	teacher.json("PUT", path, update, 422, nil)
	update["slots"] = []slot{{7, "08:00", "09:30"}}
	teacher.json("PUT", path, update, 200, nil)
	var list []withSlots
	teacher.json("GET", "/v1/manage/classes", nil, 200, &list)
	for _, x := range list {
		if x.ID == c.ID && !slices.Equal(x.Slots, []slot{{7, "08:00", "09:30"}}) || x.ID != c.ID && !slices.Equal(x.Slots, want) {
			t.Fatalf("listed class %d slots = %+v", x.ID, x.Slots)
		}
	}
	update["slots"] = []slot{}
	got = withSlots{}
	teacher.json("PUT", path, update, 200, &got)
	if got.Slots == nil || len(got.Slots) != 0 {
		t.Fatalf("cleared slots = %#v, want []", got.Slots)
	}
	teacher.json("DELETE", path, nil, 204, nil)
}

type studentPage struct {
	Items []struct {
		ID      int64  `json:"id"`
		Email   string `json:"email"`
		Classes []struct {
			ID int64 `json:"id"`
		} `json:"classes"`
	} `json:"items"`
	Total int `json:"total"`
}

func TestBulkMembers(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	c := createClass(t, teacher, 5)
	members := fmt.Sprintf("/v1/manage/classes/%d/members", c.ID)
	// 120 students, straight into the table: signing them up would hash 120 passwords.
	if _, err := a.Pool.Exec(context.Background(), `INSERT INTO users (email, name, password_hash)
		SELECT 'hs' || n || '@example.com', 'Học sinh ' || n, 'x' FROM generate_series(1, 120) n`); err != nil {
		t.Fatal(err)
	}
	list := func(query string) studentPage {
		var p studentPage
		// q=hs keeps the seeded sample students out of the counts.
		teacher.json("GET", "/v1/manage/students"+query+"&q=hs", nil, 200, &p)
		return p
	}
	p1, p3 := list("?class=none"), list("?class=none&page=3")
	if p1.Total != 120 || len(p1.Items) != 50 || len(p3.Items) != 20 || p1.Items[0].Classes == nil {
		t.Fatalf("pages: total %d, sizes %d and %d", p1.Total, len(p1.Items), len(p3.Items))
	}

	type result struct {
		Added    int      `json:"added"`
		Already  int      `json:"already"`
		NotFound []string `json:"not_found"`
	}
	ids := []int64{}
	for _, s := range p1.Items {
		ids = append(ids, s.ID)
	}
	var r result
	teacher.json("POST", members, map[string]any{"user_ids": append(ids, 999999, userID(t, teacher))}, 200, &r)
	if r.Added != 50 || r.Already != 0 {
		t.Fatalf("add ticked = %+v", r)
	}
	r = result{}
	emails := []string{" " + strings.ToUpper(p1.Items[0].Email), p3.Items[0].Email, "la@example.com", "La@example.com", "teacher@example.com"}
	teacher.json("POST", members, map[string]any{"emails": emails}, 200, &r)
	if r.Added != 1 || r.Already != 1 || !slices.Equal(r.NotFound, []string{"la@example.com", "teacher@example.com"}) {
		t.Fatalf("add pasted = %+v", r)
	}
	if in, out := list(fmt.Sprintf("?class=%d", c.ID)), list("?class=none"); in.Total != 51 || out.Total != 69 {
		t.Fatalf("in class %d, without %d", in.Total, out.Total)
	}

	teacher.json("POST", members, map[string]any{}, 422, nil)
	teacher.json("POST", members, map[string]any{"user_ids": make([]int64, 1001)}, 422, nil)
	teacher.json("POST", "/v1/manage/classes/999999/members", map[string]any{"user_ids": ids}, 404, nil)
	teacher.json("GET", "/v1/manage/students?class=x", nil, 400, nil)
	teacher.json("GET", "/v1/manage/students?page=0", nil, 400, nil)
	student := registerStudent(t, srv.URL, "tu-them@example.com", "Học sinh")
	student.json("POST", members, map[string]any{"user_ids": []int64{userID(t, student)}}, 403, nil)
	student.json("GET", "/v1/manage/students", nil, 403, nil)
}

func TestJoinCode(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "vao-lop@example.com", "Học sinh")
	c := createClass(t, teacher, 5)
	path := fmt.Sprintf("/v1/manage/classes/%d", c.ID)
	var d struct {
		JoinCode *string `json:"join_code"`
	}
	teacher.json("GET", path, nil, 200, &d)
	if d.JoinCode != nil {
		t.Fatalf("a new class has code %q, want none", *d.JoinCode)
	}
	var first, second struct {
		JoinCode string `json:"join_code"`
	}
	teacher.json("POST", path+"/join-code", nil, 200, &first)
	student.json("POST", path+"/join-code", nil, 403, nil)

	var inv struct {
		ID     int64 `json:"id"`
		Member bool  `json:"member"`
	}
	code := "/v1/class-codes/"
	newClient(t, srv.URL, false).json("GET", code+first.JoinCode, nil, 401, nil)
	student.json("GET", code+strings.ToLower(first.JoinCode), nil, 200, &inv)
	if inv.ID != c.ID || inv.Member {
		t.Fatalf("invite = %+v", inv)
	}
	teacher.json("POST", code+first.JoinCode+"/join", nil, 422, nil) // staff do not join
	student.json("POST", code+first.JoinCode+"/join", nil, 200, nil)
	student.json("POST", code+first.JoinCode+"/join", nil, 200, &inv) // twice is fine
	var mine []classSummary
	student.json("GET", "/v1/me/classes", nil, 200, &mine)
	if !inv.Member || len(mine) != 1 || mine[0].ID != c.ID {
		t.Fatalf("after joining: invite %+v, classes %+v", inv, mine)
	}

	teacher.json("POST", path+"/join-code", nil, 200, &second)
	student.json("GET", code+first.JoinCode, nil, 404, nil)
	student.json("GET", code+second.JoinCode, nil, 200, nil)
	teacher.json("DELETE", path+"/join-code", nil, 204, nil)
	student.json("POST", code+second.JoinCode+"/join", nil, 404, nil)
	teacher.json("POST", "/v1/manage/classes/999999/join-code", nil, 404, nil)
}

// One Wi-Fi, many students: only repeated tries on the same account are stopped early.
func TestLoginLimitPerAccount(t *testing.T) {
	_, srv := setup(t)
	c := newClient(t, srv.URL, false)
	try := func(email string) int {
		status, _ := c.do("POST", "/v1/auth/login", map[string]string{"email": email, "password": "sai-mat-khau"})
		return status
	}
	for i := range 30 {
		if got := try(fmt.Sprintf("ban%d@example.com", i)); got != 401 {
			t.Fatalf("student %d: status %d, want 401", i, got)
		}
	}
	for i := range 10 {
		if got := try("mot@example.com"); got != 401 {
			t.Fatalf("try %d: status %d, want 401", i, got)
		}
	}
	if got := try(" MOT@example.com"); got != 429 {
		t.Fatalf("11th try on one account: status %d, want 429", got)
	}
}
