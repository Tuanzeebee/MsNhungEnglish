package app

import (
	"context"
	"testing"

	"msnhung/api/internal/progress"
)

func TestLook(t *testing.T) {
	_, srv := setup(t)
	c := newClient(t, srv.URL, false)
	var me struct{ Theme, Background string }
	c.json("POST", "/v1/auth/register", map[string]string{"email": "look@example.com", "name": "Look", "password": "password-1"}, 201, nil)
	c.json("GET", "/v1/me", nil, 200, &me)
	if me.Theme != "atlas" || me.Background != "default" {
		t.Fatalf("new account looks like %+v", me)
	}
	c.json("PUT", "/v1/me/look", map[string]string{"theme": "orbit", "background": "whale"}, 200, nil)
	c.json("GET", "/v1/me", nil, 200, &me)
	if me.Theme != "orbit" || me.Background != "whale" {
		t.Fatalf("look not saved: %+v", me)
	}
	if s, _ := c.do("PUT", "/v1/me/look", map[string]string{"theme": "neon", "background": "whale"}); s != 422 {
		t.Fatalf("unknown theme: status %d", s)
	}
	if s, _ := newClient(t, srv.URL, false).do("PUT", "/v1/me/look", map[string]string{"theme": "atlas", "background": "default"}); s != 401 {
		t.Fatalf("anonymous: status %d", s)
	}
}

// Saving the known words again must not move the day they were learned, and unmarking keeps the XP.
func TestProgressKeepsLearningDays(t *testing.T) {
	a, srv := setup(t)
	ctx := context.Background()
	if _, err := a.Seed(ctx); err != nil {
		t.Fatal(err)
	}
	c := newClient(t, srv.URL, false)
	c.json("POST", "/v1/auth/register", map[string]string{"email": "xp@example.com", "name": "XP", "password": "password-1"}, 201, nil)
	var sets []struct{ Words []struct{ ID int64 } }
	c.json("GET", "/v1/vocab-sets", nil, 200, &sets)
	w := sets[0].Words
	put := func(ids ...int64) {
		t.Helper()
		c.json("PUT", "/v1/me/known-words", map[string]any{"word_ids": append([]int64{}, ids...)}, 200, nil)
	}
	get := func() (p progress.Progress) {
		t.Helper()
		c.json("GET", "/v1/me/progress", nil, 200, &p)
		return p
	}

	put(w[0].ID, w[1].ID)
	if _, err := a.Pool.Exec(ctx, "UPDATE user_known_words SET created_at = now() - interval '1 day'"); err != nil {
		t.Fatal(err)
	}
	put(w[0].ID, w[1].ID, w[2].ID) // one new word today
	if p := get(); p.XP != 6 || p.Streak != 2 || p.Tasks[0].Value != 1 {
		t.Fatalf("after a day: %+v; want 6 XP, streak 2, 1 word today", p)
	}
	put()
	put(w[0].ID) // marking it again earns nothing
	if p := get(); p.XP != 6 || p.Tasks[0].Value != 1 || p.WordCount != 3 {
		t.Fatalf("after unmarking: %+v; want the same XP", p)
	}
	var known struct {
		WordIDs []int64 `json:"word_ids"`
	}
	c.json("GET", "/v1/me/known-words", nil, 200, &known)
	if len(known.WordIDs) != 1 || known.WordIDs[0] != w[0].ID {
		t.Fatalf("known words = %v, want only %d", known.WordIDs, w[0].ID)
	}
}

// Late evening in Vietnam is still the same Vietnamese day; one exam counts once a day with its best result.
func TestProgressExamDays(t *testing.T) {
	a, srv := setup(t)
	ctx := context.Background()
	if _, err := a.Seed(ctx); err != nil {
		t.Fatal(err)
	}
	c := newClient(t, srv.URL, false)
	c.json("POST", "/v1/auth/register", map[string]string{"email": "days@example.com", "name": "Days", "password": "password-1"}, 201, nil)
	_, err := a.Pool.Exec(ctx, `
		INSERT INTO attempts (user_id, exam_id, deadline_at, submitted_at, correct, total)
		SELECT u.id, e.id, now(), at, correct, 10
		FROM (SELECT id FROM users WHERE email = 'days@example.com') u, (SELECT min(id) AS id FROM exams) e,
		     (VALUES (timestamptz '2026-01-05 23:30+07', 4), (timestamptz '2026-01-05 08:00+07', 7), (timestamptz '2026-01-06 00:10+07', 3)) v (at, correct)`)
	if err != nil {
		t.Fatal(err)
	}
	var p progress.Progress
	c.json("GET", "/v1/me/progress", nil, 200, &p)
	if p.XP != 10 || p.ExamCount != 1 || p.Badges[2].Value != 2 {
		t.Fatalf("%+v; want 7 + 3 XP, 1 exam, best streak 2", p)
	}
}
