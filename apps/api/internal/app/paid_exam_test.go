package app

import (
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"msnhung/api/internal/storage"
)

const (
	fakePublic  = "http://files.test/bucket/"
	fakePrivate = "http://files.test/private/"
)

// fakeFiles stands in for S3: signing appends "?sig", copies are only recorded.
type fakeFiles struct {
	copied []string
	pdfs   map[string][]byte // canonical URL → content
}

func (f *fakeFiles) IsPrivate(u string) bool { return strings.HasPrefix(u, fakePrivate) }
func (f *fakeFiles) Canonical(u string) string {
	if !f.IsPrivate(u) {
		return u
	}
	plain, _, _ := strings.Cut(u, "?")
	return plain
}
func (f *fakeFiles) Sign(_ context.Context, u string) (string, error) {
	if !f.IsPrivate(u) {
		return u, nil
	}
	return f.Canonical(u) + "?sig=1", nil
}
func (f *fakeFiles) SignDownload(ctx context.Context, u, _ string) (string, error) {
	return f.Sign(ctx, u)
}
func (f *fakeFiles) MakePrivate(_ context.Context, u string) (string, error) {
	if f.IsPrivate(u) {
		return f.Canonical(u), nil
	}
	key, ok := strings.CutPrefix(u, fakePublic)
	if !ok {
		return "", storage.ErrForeignURL
	}
	f.copied = append(f.copied, key)
	return fakePrivate + key, nil
}
func (f *fakeFiles) ReadPrivate(_ context.Context, u string, limit int64) ([]byte, error) {
	b, ok := f.pdfs[f.Canonical(u)]
	if !ok {
		return nil, storage.ErrForeignURL
	}
	if int64(len(b)) > limit {
		return nil, storage.ErrTooLarge
	}
	return b, nil
}

func useFakeFiles(a *App) *fakeFiles {
	f := &fakeFiles{pdfs: map[string][]byte{fakePrivate + "exam.pdf": []byte("%PDF-1.7 test"), fakePrivate + "fake.pdf": []byte("GIF89a")}}
	a.Exams.Files = f
	return f
}

// saleExam is a two-question exam body with files; price 0 leaves it free.
func saleExam(title string, price int64) map[string]any {
	q := func(p string) map[string]any {
		return map[string]any{"prompt": p, "explanation": "Vì sao " + p, "options": []map[string]any{
			{"content": "yes", "is_correct": true}, {"content": "no", "is_correct": false},
		}}
	}
	return map[string]any{
		"title": title, "skill": "Listening", "level": "Trung cấp", "minutes": 30, "price_vnd": price,
		"sale_blurb": "[Dữ liệu mẫu] mô tả", "pdf_url": fakePrivate + "exam.pdf", "audio_url": fakePublic + "whole.mp3",
		"sections": []map[string]any{{
			"audio_url": fakePublic + "part.mp3", "image_urls": []string{fakePublic + "a.jpg", fakePublic + "a.jpg"},
			"questions": []map[string]any{q("Q1"), q("Q2")},
		}},
	}
}

type savedExam struct {
	ID       int64   `json:"id"`
	PriceVND int64   `json:"price_vnd"`
	AudioURL *string `json:"audio_url"`
	PDFURL   *string `json:"pdf_url"`
	Sections []struct {
		AudioURL  *string  `json:"audio_url"`
		ImageURLs []string `json:"image_urls"`
	} `json:"sections"`
}

func createExam(teacher *client, body map[string]any) savedExam {
	teacher.t.Helper()
	var e savedExam
	teacher.json("POST", "/v1/exams", body, 201, &e)
	return e
}

func mustExec(t *testing.T, a *App, sql string, args ...any) {
	t.Helper()
	if _, err := a.Pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

// grantOrder writes an order straight into the database, as if it had been paid.
func grantOrder(t *testing.T, a *App, email, code, status string, examIDs ...int64) {
	t.Helper()
	mustExec(t, a, `INSERT INTO exam_orders (code, user_id, subtotal_vnd, total_vnd, status, expires_at)
		SELECT $1, id, 50000, 50000, $2, now() + interval '1 day' FROM users WHERE email = $3`, code, status, email)
	for _, id := range examIDs {
		mustExec(t, a, `INSERT INTO exam_order_exams (order_id, exam_id) SELECT id, $2 FROM exam_orders WHERE code = $1`, code, id)
	}
}

func wantStatus(t *testing.T, c *client, method, path string, want int) []byte {
	t.Helper()
	s, b := c.do(method, path, nil)
	if s != want {
		t.Errorf("%s %s = %d, want %d: %.200s", method, path, s, want, b)
	}
	return b
}

func TestPaidExamAccess(t *testing.T) {
	a, srv := setup(t)
	useFakeFiles(a)
	teacher := teacherClient(t, a, srv.URL)
	visitor := newClient(t, srv.URL, false)
	other := registerStudent(t, srv.URL, "a@example.com", "Bạn A")
	buyer := registerStudent(t, srv.URL, "b@example.com", "Bạn B")

	// A takes the exam while it is still free, then it goes on sale.
	body := saleExam("[Dữ liệu mẫu] Đề bán", 0)
	e := createExam(teacher, body)
	path := fmt.Sprintf("/v1/exams/%d", e.ID)
	var att struct{ ID int64 }
	other.json("POST", path+"/attempts", nil, 201, &att)
	other.json("POST", fmt.Sprintf("/v1/attempts/%d/submit", att.ID), map[string]any{"answers": []any{}}, 200, nil)
	body["price_vnd"] = 50000
	teacher.json("PUT", path, body, 200, nil)
	grantOrder(t, a, "b@example.com", "MNAAAAAAAA", "paid", e.ID)

	check := func(c *client, view, start int) {
		t.Helper()
		wantStatus(t, c, "GET", path, view)
		wantStatus(t, c, "POST", path+"/attempts", start)
	}
	check(visitor, 404, 401)
	check(other, 404, 404)
	check(buyer, 200, 201)
	check(teacher, 200, 201)
	if b := wantStatus(t, buyer, "GET", path, 200); strings.Contains(string(b), "pdf_url") || strings.Contains(string(b), "exam.pdf") {
		t.Errorf("the buyer's view must not carry the plain PDF link: %s", b)
	}

	type row struct {
		ID       int64   `json:"id"`
		PriceVND int64   `json:"price_vnd"`
		AudioURL *string `json:"audio_url"`
	}
	free := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề miễn phí", 0))
	list := func(c *client) (rows []row) {
		c.json("GET", "/v1/exams", nil, 200, &rows)
		return rows
	}
	for _, c := range []*client{visitor, other, buyer} {
		seenFree := false
		for _, r := range list(c) {
			seenFree = seenFree || r.ID == free.ID
			if r.ID == e.ID || r.AudioURL != nil {
				t.Errorf("listing for students leaks %+v", r)
			}
		}
		if !seenFree {
			t.Error("the free exam is missing from the listing")
		}
	}
	if !slices.ContainsFunc(list(teacher), func(r row) bool { return r.ID == e.ID && r.PriceVND == 50000 }) {
		t.Error("staff must see the paid exam and its price")
	}

	// A keeps the score but not the questions.
	var res struct {
		Locked       bool    `json:"locked"`
		Total        int     `json:"total"`
		ExamAudioURL *string `json:"exam_audio_url"`
		Sections     []any   `json:"sections"`
	}
	other.json("GET", fmt.Sprintf("/v1/attempts/%d", att.ID), nil, 200, &res)
	if !res.Locked || res.Total != 2 || res.ExamAudioURL != nil || len(res.Sections) != 0 {
		t.Errorf("review of an exam now for sale = %+v", res)
	}

	// Sold exams cannot be deleted; unpublishing keeps them for the buyer.
	if s, b := teacher.do("DELETE", path, nil); s != 409 || errCode(t, b) != "conflict" {
		t.Errorf("deleting a sold exam = %d %s", s, b)
	}
	body["published"] = false
	teacher.json("PUT", path, body, 200, nil)
	check(buyer, 200, 201)
	check(other, 404, 404)
	mustExec(t, a, `UPDATE exam_orders SET status = 'refunded'`)
	check(buyer, 404, 404)
	if s, _ := teacher.do("DELETE", path, nil); s != 204 {
		t.Errorf("deleting after the refund = %d", s)
	}

	// Members-only free exams still need a signed-in user, and a review of an unpublished free exam stays open.
	body = saleExam("[Dữ liệu mẫu] Đề thành viên", 0)
	body["visibility"] = "members"
	m := createExam(teacher, body)
	mpath := fmt.Sprintf("/v1/exams/%d", m.ID)
	wantStatus(t, visitor, "GET", mpath, 404)
	wantStatus(t, other, "GET", mpath, 200)
	other.json("POST", mpath+"/attempts", nil, 201, &att)
	other.json("POST", fmt.Sprintf("/v1/attempts/%d/submit", att.ID), map[string]any{"answers": []any{}}, 200, nil)
	mustExec(t, a, `UPDATE exams SET published = false WHERE id = $1`, m.ID)
	other.json("GET", fmt.Sprintf("/v1/attempts/%d", att.ID), nil, 200, &res)
	if res.Locked || len(res.Sections) != 1 {
		t.Errorf("review of an unpublished free exam = %+v", res)
	}
}

func TestPaidExamPendingOrderBlocksDelete(t *testing.T) {
	a, srv := setup(t)
	useFakeFiles(a)
	teacher := teacherClient(t, a, srv.URL)
	registerStudent(t, srv.URL, "a@example.com", "Bạn A")
	e := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề bán", 50000))
	grantOrder(t, a, "a@example.com", "MNAAAAAAAA", "pending", e.ID)
	path := fmt.Sprintf("/v1/exams/%d", e.ID)
	wantStatus(t, teacher, "DELETE", path, 409)
	mustExec(t, a, `UPDATE exam_orders SET expires_at = $1`, time.Now().Add(-time.Minute))
	wantStatus(t, teacher, "DELETE", path, 204)
}

func TestPaidExamFiles(t *testing.T) {
	a, srv := setup(t)
	files := useFakeFiles(a)
	teacher := teacherClient(t, a, srv.URL)

	e := createExam(teacher, saleExam("[Dữ liệu mẫu] Đề bán", 50000))
	slices.Sort(files.copied)
	if want := []string{"a.jpg", "part.mp3", "whole.mp3"}; !slices.Equal(files.copied, want) {
		t.Fatalf("copied %v, want each file once: %v", files.copied, want)
	}
	if *e.AudioURL != fakePrivate+"whole.mp3?sig=1" || e.Sections[0].ImageURLs[1] != fakePrivate+"a.jpg?sig=1" {
		t.Fatalf("staff must get working links: %+v", e)
	}

	// The editor sends back the signed links it was given: only plain ones are stored.
	path := fmt.Sprintf("/v1/exams/%d", e.ID)
	body := saleExam("[Dữ liệu mẫu] Đề bán", 50000)
	body["audio_url"] = *e.AudioURL
	body["sections"].([]map[string]any)[0]["audio_url"] = *e.Sections[0].AudioURL
	body["sections"].([]map[string]any)[0]["image_urls"] = e.Sections[0].ImageURLs
	teacher.json("PUT", path, body, 200, nil)
	var stored string
	err := a.Pool.QueryRow(context.Background(), `SELECT concat_ws(' ', e.audio_url, e.pdf_url, s.audio_url, array_to_string(s.image_urls, ' '))
		FROM exams e JOIN exam_sections s ON s.exam_id = e.id WHERE e.id = $1`, e.ID).Scan(&stored)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(stored, "?") || strings.Contains(stored, fakePublic) || strings.Count(stored, fakePrivate) != 5 {
		t.Fatalf("stored links = %s", stored)
	}
	if len(files.copied) != 3 {
		t.Fatalf("saving again must not copy again: %v", files.copied)
	}

	// An older client that does not know about prices must not turn a paid exam into a free one.
	for _, k := range []string{"price_vnd", "sale_blurb", "pdf_url"} {
		delete(body, k)
	}
	var kept savedExam
	teacher.json("PUT", path, body, 200, &kept)
	if kept.PriceVND != 50000 || kept.PDFURL == nil {
		t.Fatalf("sale fields after a save without them = %+v", kept)
	}

	bad := func(field string, v any) {
		t.Helper()
		b := saleExam("X", 50000)
		b[field] = v
		if s, out := teacher.do("POST", "/v1/exams", b); s != 422 || !strings.Contains(string(out), field) {
			t.Errorf("%s = %v: %d %s, want 422", field, v, s, out)
		}
	}
	bad("price_vnd", 5000)
	bad("price_vnd", -1)
	bad("price_vnd", 100_000_001)
	bad("audio_url", "https://evil.test/a.mp3")
	bad("pdf_url", "https://evil.test/a.pdf")
	bad("pdf_url", fakePrivate+"fake.pdf")
	bad("sale_blurb", strings.Repeat("a", 501))
}
