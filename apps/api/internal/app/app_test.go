package app

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/auth"
	"msnhung/api/internal/config"
	"msnhung/api/internal/user"
)

// Integration tests against a real Postgres. They need TEST_DATABASE_URL (make dev creates the
// msnhung_test database) and skip otherwise. The database is wiped at the start.
// setup builds the app on a freshly migrated test database; opts adjust the config (e.g. withAI).
func setup(t *testing.T, opts ...func(*config.Config)) (*App, *httptest.Server) {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not set; skipping integration test")
	}
	if !strings.Contains(url, "test") {
		t.Fatal("TEST_DATABASE_URL must point at a database whose name contains 'test' (it gets wiped)")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	m, err := Migrator(pool)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m.DownTo(ctx, 0); err != nil {
		t.Fatal(err)
	}
	if _, err := m.Up(ctx); err != nil {
		t.Fatal(err)
	}
	cfg := config.Config{
		DatabaseURL: url, JWTSecret: []byte("integration-test-secret-0123456789abc"),
		AccessTTL: time.Minute, RefreshTTL: time.Hour, CORSOrigins: []string{"http://localhost:3000"}, S3: config.S3{Endpoint: "localhost:9000"},
		Seed: config.Seed{TeacherEmail: "teacher@example.com", TeacherName: "Cô Test", TeacherPassword: "teacher-pass-123"},
	}
	for _, opt := range opts {
		opt(&cfg)
	}
	a := New(cfg, pool)
	h, err := a.Router()
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return a, srv
}

// client is a tiny JSON HTTP client. With mobile=true it sends X-Client: mobile and a bearer token;
// otherwise it behaves like a browser (cookie jar).
type client struct {
	t      *testing.T
	base   string
	http   *http.Client
	mobile bool
	token  string
}

func newClient(t *testing.T, base string, mobile bool) *client {
	jar, _ := cookiejar.New(nil)
	return &client{t: t, base: base, http: &http.Client{Jar: jar}, mobile: mobile}
}

func (c *client) do(method, path string, body any) (int, []byte) {
	c.t.Helper()
	var r io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		r = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, c.base+path, r)
	req.Header.Set("Content-Type", "application/json")
	if c.mobile {
		req.Header.Set("X-Client", "mobile")
	}
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	res, err := c.http.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	out, _ := io.ReadAll(res.Body)
	return res.StatusCode, out
}

func (c *client) json(method, path string, body any, wantStatus int, dst any) {
	c.t.Helper()
	status, out := c.do(method, path, body)
	if status != wantStatus {
		c.t.Fatalf("%s %s: status %d, want %d: %s", method, path, status, wantStatus, out)
	}
	if dst != nil {
		if err := json.Unmarshal(out, dst); err != nil {
			c.t.Fatalf("%s %s: decode: %v: %s", method, path, err, out)
		}
	}
}

func errCode(t *testing.T, body []byte) string {
	var e struct {
		Error struct{ Code string } `json:"error"`
	}
	_ = json.Unmarshal(body, &e)
	return e.Error.Code
}

type authResp struct {
	User   user.User    `json:"user"`
	Tokens *auth.Tokens `json:"tokens"`
}

const importText = "1. She ___ to school every day.\nA. go\n*B. goes\nC. going\nGiải thích: số ít → goes.\n\n2. I have lived here ___ 2019.\nA. for\n*B. since"

func TestExamFlow(t *testing.T) {
	a, srv := setup(t)
	ctx := context.Background()

	// Health.
	var health map[string]string
	newClient(t, srv.URL, false).json("GET", "/healthz", nil, 200, &health)
	if health["status"] != "ok" {
		t.Fatalf("health = %v", health)
	}

	// In production only the teacher account is made, and never under the sample address.
	prod := *a
	prod.Config.Env = "production"
	prod.Config.Seed.TeacherEmail = "co.nhung@example.com"
	if _, err := prod.Seed(ctx); err == nil {
		t.Fatal("production seed must refuse an @example.com teacher")
	}
	prod.Config.Seed.TeacherEmail = "real-teacher@school.test"
	if _, err := prod.Seed(ctx); err != nil {
		t.Fatal(err)
	}
	var none []map[string]any
	newClient(t, srv.URL, false).json("GET", "/v1/exams", nil, 200, &none)
	if len(none) != 0 {
		t.Fatalf("production seed added %d sample exams", len(none))
	}

	// Seed is idempotent and refuses to run without a password.
	if _, err := a.Seed(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Seed(ctx); err != nil {
		t.Fatal(err)
	}
	var exams []map[string]any
	newClient(t, srv.URL, false).json("GET", "/v1/exams", nil, 200, &exams)
	if len(exams) != 4 {
		t.Fatalf("want 4 sample exams after seeding twice, got %d", len(exams))
	}
	noPass := *a
	noPass.Config.Seed.TeacherPassword = ""
	if _, err := noPass.Seed(ctx); err == nil {
		t.Fatal("seed must fail without SEED_TEACHER_PASSWORD")
	}

	// Teacher signs in as a mobile client.
	teacher := newClient(t, srv.URL, true)
	var tr authResp
	teacher.json("POST", "/v1/auth/login", map[string]string{"email": "Teacher@Example.com", "password": "teacher-pass-123"}, 200, &tr)
	if tr.Tokens == nil || tr.User.Role != "teacher" {
		t.Fatalf("mobile login must return tokens: %+v", tr)
	}
	teacher.token = tr.Tokens.AccessToken

	// Import: dry run, then real.
	var preview struct {
		Questions []any `json:"questions"`
		Errors    []any `json:"errors"`
	}
	imp := map[string]any{"title": "Đề nhập thử", "skill": "Grammar", "level": "Cơ bản", "minutes": 5, "text": importText, "dry_run": true}
	teacher.json("POST", "/v1/exams/import", imp, 200, &preview)
	if len(preview.Questions) != 2 || len(preview.Errors) != 0 {
		t.Fatalf("dry run = %+v", preview)
	}
	imp["dry_run"] = false
	var created struct {
		Exam struct {
			ID       int64 `json:"id"`
			Sections []struct {
				Questions []struct {
					ID      int64 `json:"id"`
					Options []struct {
						ID        int64 `json:"id"`
						IsCorrect bool  `json:"is_correct"`
					} `json:"options"`
				} `json:"questions"`
			} `json:"sections"`
		} `json:"exam"`
	}
	teacher.json("POST", "/v1/exams/import", imp, 201, &created)
	examID := created.Exam.ID
	qs := created.Exam.Sections[0].Questions

	// Student registers in the browser (cookies).
	student := newClient(t, srv.URL, false)
	var sr authResp
	student.json("POST", "/v1/auth/register", map[string]string{"email": "hv1@example.com", "name": "Học viên 1", "password": "student-pass"}, 201, &sr)
	if sr.Tokens != nil {
		t.Fatal("browser clients must not receive tokens in the body")
	}
	student.json("GET", "/v1/me", nil, 200, nil)

	// Authorization.
	anon := newClient(t, srv.URL, false)
	if s, b := anon.do("POST", "/v1/exams", map[string]any{}); s != 401 || errCode(t, b) != "unauthenticated" {
		t.Fatalf("anonymous create: %d %s", s, b)
	}
	if s, b := student.do("POST", "/v1/exams", map[string]any{}); s != 403 || errCode(t, b) != "forbidden" {
		t.Fatalf("student create: %d %s", s, b)
	}
	if s, _ := student.do("GET", fmt.Sprintf("/v1/manage/exams/%d", examID), nil); s != 403 {
		t.Fatalf("student must not read answers via manage endpoint, got %d", s)
	}
	if s, _ := anon.do("POST", fmt.Sprintf("/v1/exams/%d/attempts", examID), nil); s != 401 {
		t.Fatalf("anonymous attempt start: %d", s)
	}

	// The public exam never contains answers or explanations.
	status, body := anon.do("GET", fmt.Sprintf("/v1/exams/%d", examID), nil)
	if status != 200 {
		t.Fatalf("public exam: %d %s", status, body)
	}
	for _, leak := range []string{"is_correct", "explanation", "số ít"} {
		if bytes.Contains(body, []byte(leak)) {
			t.Fatalf("public exam leaks %q: %s", leak, body)
		}
	}

	// Attempt: q1 right, q2 wrong.
	var att struct {
		ID         int64     `json:"id"`
		DeadlineAt time.Time `json:"deadline_at"`
	}
	student.json("POST", fmt.Sprintf("/v1/exams/%d/attempts", examID), nil, 201, &att)
	if d := time.Until(att.DeadlineAt); d < 4*time.Minute || d > 6*time.Minute {
		t.Fatalf("deadline should be ~5 minutes away, got %v", d)
	}
	correctOf := func(i int) int64 {
		for _, o := range qs[i].Options {
			if o.IsCorrect {
				return o.ID
			}
		}
		return 0
	}
	wrongOf := func(i int) int64 {
		for _, o := range qs[i].Options {
			if !o.IsCorrect {
				return o.ID
			}
		}
		return 0
	}
	answers := map[string]any{"answers": []map[string]int64{
		{"question_id": qs[0].ID, "option_id": correctOf(0)},
		{"question_id": qs[1].ID, "option_id": wrongOf(1)},
	}}

	other := newClient(t, srv.URL, false)
	other.json("POST", "/v1/auth/register", map[string]string{"email": "hv2@example.com", "name": "Học viên 2", "password": "student-pass"}, 201, nil)
	if s, _ := other.do("POST", fmt.Sprintf("/v1/attempts/%d/submit", att.ID), answers); s != 404 {
		t.Fatalf("another student submitting: %d, want 404", s)
	}

	// Question ids that are not in the exam (teacher edited it mid-attempt) are rejected, not scored 0.
	stale := map[string]any{"answers": []map[string]int64{{"question_id": 999999, "option_id": 1}}}
	if s, b := student.do("POST", fmt.Sprintf("/v1/attempts/%d/submit", att.ID), stale); s != 409 || errCode(t, b) != "exam_changed" {
		t.Fatalf("stale question ids: %d %s, want 409 exam_changed", s, b)
	}

	var res struct {
		Correct  int `json:"correct"`
		Total    int `json:"total"`
		Sections []struct {
			Questions []struct {
				IsCorrect   bool   `json:"is_correct"`
				Explanation string `json:"explanation"`
			} `json:"questions"`
		} `json:"sections"`
	}
	student.json("POST", fmt.Sprintf("/v1/attempts/%d/submit", att.ID), answers, 200, &res)
	if res.Correct != 1 || res.Total != 2 || !res.Sections[0].Questions[0].IsCorrect || res.Sections[0].Questions[0].Explanation == "" {
		t.Fatalf("result = %+v", res)
	}
	if s, b := student.do("POST", fmt.Sprintf("/v1/attempts/%d/submit", att.ID), answers); s != 409 {
		t.Fatalf("double submit: %d %s", s, b)
	}
	student.json("GET", fmt.Sprintf("/v1/attempts/%d", att.ID), nil, 200, nil)
	if s, _ := other.do("GET", fmt.Sprintf("/v1/attempts/%d", att.ID), nil); s != 404 {
		t.Fatalf("other student reading result: %d", s)
	}
	var mine []map[string]any
	student.json("GET", "/v1/me/attempts", nil, 200, &mine)
	if len(mine) != 1 {
		t.Fatalf("history = %v", mine)
	}

	// Deadline enforcement (server clock, not the client).
	var late struct{ ID int64 }
	student.json("POST", fmt.Sprintf("/v1/exams/%d/attempts", examID), nil, 201, &late)
	if _, err := a.Pool.Exec(ctx, "UPDATE attempts SET deadline_at = now() - interval '10 minutes' WHERE id = $1", late.ID); err != nil {
		t.Fatal(err)
	}
	if s, b := student.do("POST", fmt.Sprintf("/v1/attempts/%d/submit", late.ID), answers); s != 422 || errCode(t, b) != "time_expired" {
		t.Fatalf("late submit: %d %s", s, b)
	}

	// Teacher edits and deletes; the attempt history survives deletion.
	var full map[string]any
	teacher.json("GET", fmt.Sprintf("/v1/manage/exams/%d", examID), nil, 200, &full)
	upd := map[string]any{"title": "Đề đã sửa", "skill": "Reading", "level": "Trung cấp", "minutes": 7, "cover": "mint",
		"sections": []any{map[string]any{"passage": "Read me", "questions": []any{map[string]any{
			"prompt": "Q?", "explanation": "", "options": []any{
				map[string]any{"content": "a", "is_correct": true}, map[string]any{"content": "b", "is_correct": false},
			}}}}}}
	teacher.json("PUT", fmt.Sprintf("/v1/exams/%d", examID), upd, 200, nil)
	upd["minutes"] = 0
	if s, b := teacher.do("PUT", fmt.Sprintf("/v1/exams/%d", examID), upd); s != 422 || errCode(t, b) != "validation_failed" {
		t.Fatalf("invalid update: %d %s", s, b)
	}
	teacher.json("DELETE", fmt.Sprintf("/v1/exams/%d", examID), nil, 204, nil)
	if s, _ := anon.do("GET", fmt.Sprintf("/v1/exams/%d", examID), nil); s != 404 {
		t.Fatalf("deleted exam still visible: %d", s)
	}
	student.json("GET", "/v1/me/attempts", nil, 200, &mine)
	if len(mine) != 1 {
		t.Fatalf("history lost after exam deletion: %v", mine)
	}
}

func TestRefreshRotation(t *testing.T) {
	a, srv := setup(t)
	c := newClient(t, srv.URL, true)
	var r1 authResp
	c.json("POST", "/v1/auth/register", map[string]string{"email": "rot@example.com", "name": "Rot Ation", "password": "password-1"}, 201, &r1)

	var r2 authResp
	c.json("POST", "/v1/auth/refresh", map[string]string{"refresh_token": r1.Tokens.RefreshToken}, 200, &r2)
	if r2.Tokens.RefreshToken == r1.Tokens.RefreshToken {
		t.Fatal("refresh must rotate the token")
	}
	// Reuse right after rotation is a concurrent refresh (two tabs): it fails, the new pair survives.
	if s, _ := c.do("POST", "/v1/auth/refresh", map[string]string{"refresh_token": r1.Tokens.RefreshToken}); s != 401 {
		t.Fatalf("racing refresh: %d", s)
	}
	var r2b authResp
	c.json("POST", "/v1/auth/refresh", map[string]string{"refresh_token": r2.Tokens.RefreshToken}, 200, &r2b)
	r2 = r2b
	// Later reuse of a rotated token is treated as theft: it fails and revokes the newest one too.
	if _, err := a.Pool.Exec(context.Background(), "UPDATE refresh_tokens SET revoked_at = now() - interval '1 hour' WHERE revoked_at IS NOT NULL"); err != nil {
		t.Fatal(err)
	}
	if s, _ := c.do("POST", "/v1/auth/refresh", map[string]string{"refresh_token": r1.Tokens.RefreshToken}); s != 401 {
		t.Fatalf("reused refresh token: %d", s)
	}
	if s, _ := c.do("POST", "/v1/auth/refresh", map[string]string{"refresh_token": r2.Tokens.RefreshToken}); s != 401 {
		t.Fatalf("token issued before reuse must be revoked: %d", s)
	}

	// Browser flow: refresh and logout via cookies.
	web := newClient(t, srv.URL, false)
	web.json("POST", "/v1/auth/login", map[string]string{"email": "rot@example.com", "password": "password-1"}, 200, nil)
	web.json("POST", "/v1/auth/refresh", nil, 200, nil)
	web.json("GET", "/v1/me", nil, 200, nil)
	web.json("POST", "/v1/auth/logout", nil, 204, nil)
	if s, _ := web.do("GET", "/v1/me", nil); s != 401 {
		t.Fatalf("after logout /v1/me = %d", s)
	}
	if s, b := web.do("POST", "/v1/auth/login", map[string]string{"email": "rot@example.com", "password": "wrong"}); s != 401 || errCode(t, b) != "unauthenticated" {
		t.Fatalf("wrong password: %d %s", s, b)
	}
	if s, b := web.do("POST", "/v1/auth/register", map[string]string{"email": "ROT@example.com", "name": "Dup", "password": "password-1"}); s != 409 {
		t.Fatalf("duplicate email (case-insensitive): %d %s", s, b)
	}
}

// Sample students can sign in after a dev seed, and are never created in production.
func TestSeedStudents(t *testing.T) {
	a, srv := setup(t)
	login := map[string]string{"email": "sinhvien01@example.com", "password": "teacher-pass-123"}
	prod := *a
	prod.Config.Env = "production"
	prod.Config.Seed.TeacherEmail = "real-teacher@school.test" // sample addresses are refused
	if _, err := prod.Seed(context.Background()); err != nil {
		t.Fatal(err)
	}
	newClient(t, srv.URL, false).json("POST", "/v1/auth/login", login, 401, nil)

	if _, err := a.Seed(context.Background()); err != nil {
		t.Fatal(err)
	}
	var res authResp
	newClient(t, srv.URL, false).json("POST", "/v1/auth/login", login, 200, &res)
	if res.User.Role != "student" {
		t.Fatalf("role = %q, want student", res.User.Role)
	}
}

func TestVocabAndLeads(t *testing.T) {
	a, srv := setup(t)
	if _, err := a.Seed(context.Background()); err != nil {
		t.Fatal(err)
	}
	anon := newClient(t, srv.URL, false)
	var sets []struct {
		Slug  string `json:"slug"`
		Words []struct {
			ID int64 `json:"id"`
		} `json:"words"`
	}
	anon.json("GET", "/v1/vocab-sets", nil, 200, &sets)
	if len(sets) != 3 || len(sets[0].Words) != 8 {
		t.Fatalf("vocab sets = %+v", sets)
	}

	c := newClient(t, srv.URL, false)
	c.json("POST", "/v1/auth/register", map[string]string{"email": "vocab@example.com", "name": "Vocab", "password": "password-1"}, 201, nil)
	ids := []int64{sets[0].Words[0].ID, sets[0].Words[1].ID, 999999}
	var known struct {
		WordIDs []int64 `json:"word_ids"`
	}
	c.json("PUT", "/v1/me/known-words", map[string]any{"word_ids": ids}, 200, &known)
	if len(known.WordIDs) != 2 {
		t.Fatalf("unknown ids must be dropped: %v", known.WordIDs)
	}
	c.json("PUT", "/v1/me/known-words", map[string]any{"word_ids": []int64{}}, 200, &known)
	c.json("GET", "/v1/me/known-words", nil, 200, &known)
	if len(known.WordIDs) != 0 {
		t.Fatalf("known words not cleared: %v", known.WordIDs)
	}

	anon.json("POST", "/v1/leads", map[string]any{"name": "Phụ huynh A", "phone": "0901 234 567", "goal": "TOEIC 650", "consent": true}, 201, nil)
	status, body := anon.do("POST", "/v1/leads", map[string]any{"name": "B", "phone": "abc", "consent": false})
	if status != 422 {
		t.Fatalf("invalid lead: %d %s", status, body)
	}
	for _, field := range []string{"name", "phone", "consent"} {
		if !bytes.Contains(body, []byte(`"`+field+`"`)) {
			t.Errorf("validation details missing %q: %s", field, body)
		}
	}
	if s, _ := anon.do("POST", "/v1/leads", map[string]any{"name": "Ok", "phone": "0901234567", "consent": true, "unknown": 1}); s != 400 {
		t.Fatalf("unknown fields must be rejected with 400, got %d", s)
	}
}

// TOEIC exams: members-only visibility, transcript hidden until submit, practice mode by part.
func TestToeicFlow(t *testing.T) {
	a, srv := setup(t)
	if _, err := a.Seed(context.Background()); err != nil {
		t.Fatal(err)
	}
	teacher := newClient(t, srv.URL, false)
	teacher.json("POST", "/v1/auth/login", map[string]string{"email": "teacher@example.com", "password": "teacher-pass-123"}, 200, nil)

	opts := func(correct int, letters ...string) []map[string]any {
		out := []map[string]any{}
		for i, l := range letters {
			out = append(out, map[string]any{"content": l, "is_correct": i == correct})
		}
		return out
	}
	var created struct{ ID int64 }
	teacher.json("POST", "/v1/exams", map[string]any{
		"title": "ETS 2023 – Test 3", "skill": "TOEIC", "level": "Trung cấp", "minutes": 120, "visibility": "members",
		"audio_url": "https://cdn.example.com/test3.mp3",
		"sections": []map[string]any{
			{"part": 1, "image_urls": []string{"https://cdn.example.com/p1.jpg"}, "audio_start_ms": 1000, "audio_end_ms": 9000,
				"transcript": "Look at the picture", "questions": []map[string]any{{"prompt": "", "options": opts(0, "A", "B", "C", "D")}}},
			{"part": 5, "questions": []map[string]any{{"prompt": "She ___ to work.", "options": opts(1, "go", "goes", "going", "gone")}}},
		},
	}, 201, &created)
	toeicPath := fmt.Sprintf("/v1/exams/%d", created.ID)

	// Guests neither list nor open a members-only exam.
	guest := newClient(t, srv.URL, false)
	var list []map[string]any
	guest.json("GET", "/v1/exams", nil, 200, &list)
	for _, e := range list {
		if int64(e["id"].(float64)) == created.ID {
			t.Fatal("guest must not see a members-only exam")
		}
	}
	if s, _ := guest.do("GET", toeicPath, nil); s != 404 {
		t.Fatalf("guest GET members exam: %d, want 404", s)
	}

	student := newClient(t, srv.URL, false)
	student.json("POST", "/v1/auth/register", map[string]string{"email": "toeic@example.com", "name": "Học viên", "password": "student-pass"}, 201, nil)
	student.json("GET", "/v1/exams", nil, 200, &list)
	seen := false
	for _, e := range list {
		seen = seen || int64(e["id"].(float64)) == created.ID
	}
	if !seen {
		t.Fatal("signed-in student must see the members-only exam")
	}
	_, body := student.do("GET", toeicPath, nil)
	if strings.Contains(string(body), "transcript") || strings.Contains(string(body), "Look at the picture") {
		t.Fatalf("public exam leaks the transcript: %s", body)
	}
	var pub struct {
		Sections []struct {
			Part      int `json:"part"`
			Questions []struct {
				ID      int64 `json:"id"`
				Options []struct {
					ID int64 `json:"id"`
				} `json:"options"`
			} `json:"questions"`
		} `json:"sections"`
	}
	_ = json.Unmarshal(body, &pub)
	p1Q, p5Q := pub.Sections[0].Questions[0], pub.Sections[1].Questions[0]

	attempts := toeicPath + "/attempts"
	for _, bad := range []map[string]any{{"mode": "practice", "parts": []int{}}, {"mode": "practice", "parts": []int{9}}, {"mode": "speed"}} {
		if s, b := student.do("POST", attempts, bad); s != 422 {
			t.Fatalf("start %v: %d %s, want 422", bad, s, b)
		}
	}

	var att struct {
		ID         int64
		Mode       string
		StartedAt  time.Time `json:"started_at"`
		DeadlineAt time.Time `json:"deadline_at"`
	}
	student.json("POST", attempts, map[string]any{"mode": "practice", "parts": []int{5}}, 201, &att)
	if d := att.DeadlineAt.Sub(att.StartedAt); att.Mode != "practice" || d < 1439*time.Minute || d > 1441*time.Minute {
		t.Fatalf("practice attempt: mode %q, duration %v", att.Mode, d)
	}
	submit := fmt.Sprintf("/v1/attempts/%d/submit", att.ID)
	answer := func(qid, oid int64) map[string]any {
		return map[string]any{"answers": []map[string]int64{{"question_id": qid, "option_id": oid}}}
	}
	if s, b := student.do("POST", submit, answer(p1Q.ID, p1Q.Options[0].ID)); s != 409 || errCode(t, b) != "exam_changed" {
		t.Fatalf("answering a part outside the practice: %d %s, want 409", s, b)
	}
	var res struct {
		ExamAudioURL string `json:"exam_audio_url"`
		Correct      int    `json:"correct"`
		Total        int    `json:"total"`
		PartScores   []struct {
			Part, Correct, Total int
		} `json:"part_scores"`
		Sections []struct {
			Transcript string `json:"transcript"`
		} `json:"sections"`
	}
	student.json("POST", submit, answer(p5Q.ID, p5Q.Options[1].ID), 200, &res)
	if res.Correct != 1 || res.Total != 1 || len(res.Sections) != 1 || len(res.PartScores) != 1 ||
		res.PartScores[0].Part != 5 || res.PartScores[0].Correct != 1 || res.PartScores[0].Total != 1 {
		t.Fatalf("practice result: %+v", res)
	}

	// Exam mode (no body) grades everything and reveals the transcript after submission.
	student.json("POST", attempts, nil, 201, &att)
	student.json("POST", fmt.Sprintf("/v1/attempts/%d/submit", att.ID), answer(p1Q.ID, p1Q.Options[0].ID), 200, &res)
	if res.Total != 2 || res.Correct != 1 || res.Sections[0].Transcript != "Look at the picture" ||
		res.ExamAudioURL != "https://cdn.example.com/test3.mp3" {
		t.Fatalf("exam result: %+v", res)
	}

	// Practice is TOEIC-only.
	var grammar struct{ ID int64 }
	teacher.json("POST", "/v1/exams", map[string]any{
		"title": "Grammar", "skill": "Grammar", "level": "Cơ bản", "minutes": 10,
		"sections": []map[string]any{{"part": 5, "questions": []map[string]any{{"prompt": "Q", "options": opts(0, "a", "b")}}}},
	}, 201, &grammar)
	if s, _ := student.do("POST", fmt.Sprintf("/v1/exams/%d/attempts", grammar.ID), map[string]any{"mode": "practice", "parts": []int{5}}); s != 422 {
		t.Fatalf("practice on a non-TOEIC exam: %d, want 422", s)
	}
}
