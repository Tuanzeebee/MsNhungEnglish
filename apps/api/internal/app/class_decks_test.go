package app

import (
	"context"
	"fmt"
	"slices"
	"testing"
)

// A class with several word banks: each has its own mark, and nothing done to one touches the others.
func TestClassDecks(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	travel, health, work := createDeck(t, teacher, 30), createDeck(t, teacher, 40), createDeck(t, teacher, 20)

	var c classSummary
	teacher.json("POST", "/v1/manage/classes", map[string]any{"name": "[Dữ liệu mẫu] B1 chưa có kho"}, 201, &c)
	if c.VocabSets == nil || len(c.VocabSets) != 0 || c.current() != 0 {
		t.Fatalf("class without banks = %+v", c)
	}
	path := fmt.Sprintf("/v1/manage/classes/%d", c.ID)
	save := func(ids ...int64) (got classSummary) {
		t.Helper()
		teacher.json("PUT", path, map[string]any{"name": c.Name, "batch_size": 20, "vocab_set_ids": append([]int64{}, ids...)}, 200, &got)
		return got
	}
	order := func(c classSummary) []int64 {
		ids := make([]int64, len(c.VocabSets))
		for i, d := range c.VocabSets {
			ids[i] = d.ID
		}
		return ids
	}
	end := func(deck int64, from, to, status int) (got classSummary) {
		t.Helper()
		teacher.json("POST", path+"/sessions", map[string]any{"vocab_set_id": deck, "from": from, "to": to, "kind": "normal"}, status, &got)
		return got
	}

	if got := save(health, travel, health); !slices.Equal(order(got), []int64{health, travel}) || got.current() != health {
		t.Fatalf("two banks = %+v", got)
	}
	// The same words 1–20 of two banks within seconds are two checks, and each bank keeps its own mark.
	end(health, 1, 20, 201)
	if got := end(travel, 1, 20, 201); !slices.Equal(got.marks(), []int{20, 20}) || got.current() != travel {
		t.Fatalf("after a check in each = %+v, want travel as the current one", got)
	}
	end(work, 1, 20, 404)    // not a bank of this class
	end(travel, 21, 31, 422) // travel has 30 words, though health has more
	if got := end(travel, 21, 30, 201); got.current() != health {
		t.Fatalf("travel is done: current = %d, want health %d", got.current(), health)
	}

	// Another order, a new bank and an update that leaves the banks out: the marks stay.
	if got := save(travel, work, health); !slices.Equal(order(got), []int64{travel, work, health}) || !slices.Equal(got.marks(), []int{30, 0, 20}) {
		t.Fatalf("after adding work = %+v", got)
	}
	var kept classSummary
	teacher.json("PUT", path, map[string]any{"name": "[Dữ liệu mẫu] B1", "batch_size": 10}, 200, &kept)
	if !slices.Equal(kept.marks(), []int{30, 0, 20}) {
		t.Fatalf("a rename changed the marks: %+v", kept)
	}
	teacher.json("PUT", path, map[string]any{"name": c.Name, "batch_size": 20, "vocab_set_ids": []int64{work, 999999}}, 422, nil)

	// Deleting words of travel moves travel's mark and history only.
	teacher.json("PUT", deckPath(travel)+"/words", map[string]any{"delete": getDeck(t, teacher, travel).ids()[:5]}, 200, nil)
	var d classDetail
	teacher.json("GET", path, nil, 200, &d)
	if !slices.Equal(d.marks(), []int{25, 0, 20}) || len(d.Sessions) != 3 {
		t.Fatalf("after deleting 5 words of travel = %+v", d)
	}
	for i, want := range []struct {
		deck     int64
		from, to int
	}{{travel, 16, 25}, {travel, 1, 15}, {health, 1, 20}} {
		if s := d.Sessions[i]; s.VocabSetID == nil || *s.VocabSetID != want.deck || s.From != want.from || s.To != want.to {
			t.Fatalf("session %d = %+v, want %+v", i, s, want)
		}
	}

	// A bank taken out loses its mark, its history stays; deleted for good, the history no longer names it.
	if got := save(health, work); !slices.Equal(got.marks(), []int{20, 0}) {
		t.Fatalf("without travel = %+v", got)
	}
	teacher.json("DELETE", deckPath(travel), nil, 204, nil)
	d = classDetail{}
	teacher.json("GET", path, nil, 200, &d)
	if len(d.Sessions) != 3 || d.Sessions[0].VocabSetID != nil || d.Sessions[2].VocabSetID == nil {
		t.Fatalf("history after deleting travel = %+v", d.Sessions)
	}
	if got := save(); len(got.VocabSets) != 0 {
		t.Fatalf("all banks out = %+v", got)
	}
}

// The community page: a bank shows there while it is public, and the teacher can go on editing it.
func TestPublicDeck(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "cong-dong@example.com", "Học sinh")
	guest := newClient(t, srv.URL, false)
	id := createDeck(t, teacher, 3)
	path := deckPath(id)
	type set struct {
		ID    int64  `json:"id"`
		Title string `json:"title"`
		Level string `json:"level"`
		Words []any  `json:"words"`
	}
	find := func() *set {
		t.Helper()
		var sets []set
		guest.json("GET", "/v1/vocab-sets", nil, 200, &sets)
		if i := slices.IndexFunc(sets, func(s set) bool { return s.ID == id }); i >= 0 {
			return &sets[i]
		}
		return nil
	}

	var got deckSummary
	teacher.json("PUT", path, map[string]any{"title": " Travel ", "level": "B1", "public": true}, 200, &got)
	if got.Title != "Travel" || got.Level != "B1" || !got.Public || got.WordCount != 3 {
		t.Fatalf("published = %+v", got)
	}
	if s := find(); s == nil || s.Title != "Travel" || s.Level != "B1" || len(s.Words) != 3 {
		t.Fatalf("public page = %+v", s)
	}
	teacher.json("PUT", path+"/words", map[string]any{"add": sampleWords(1)}, 200, nil)
	if s := find(); len(s.Words) != 4 {
		t.Fatalf("a word added to a public bank does not show: %+v", s)
	}
	teacher.json("PUT", path, map[string]any{"title": "Travel", "level": "", "public": false}, 200, nil)
	if find() != nil {
		t.Fatal("a bank made private again is still public")
	}

	teacher.json("PUT", path, map[string]any{"title": " ", "level": "B1"}, 422, nil)
	teacher.json("PUT", path, map[string]any{"title": "Travel", "level": "B9"}, 422, nil)
	teacher.json("POST", "/v1/manage/vocab-sets", map[string]any{"title": "Kho", "level": "x", "words": sampleWords(1)}, 422, nil)
	teacher.json("PUT", deckPath(999999), map[string]any{"title": "Travel"}, 404, nil)
	student.json("PUT", path, map[string]any{"title": "Travel", "public": true}, 403, nil)
	var sets []set
	guest.json("GET", "/v1/vocab-sets", nil, 200, &sets) // only the samples are left
	teacher.json("PUT", deckPath(sets[0].ID), map[string]any{"title": "Của cô"}, 404, nil)
}

// The migration carries a class's bank, mark and history over, both ways.
func TestClassDecksMigration(t *testing.T) {
	a, _ := setup(t)
	ctx := context.Background()
	m, err := Migrator(a.Pool)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := m.DownTo(ctx, 21); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Pool.Exec(ctx, `
		INSERT INTO vocab_sets (slug, title, public) VALUES ('mig-a', 'A', false), ('mig-b', 'B', false);
		INSERT INTO classes (name, vocab_set_id, progress) SELECT 'Lớp ' || title, id, 7 FROM vocab_sets WHERE slug LIKE 'mig-%';
		INSERT INTO class_sessions (class_id, from_pos, to_pos, kind) SELECT id, 1, 7, 'normal' FROM classes`); err != nil {
		t.Fatal(err)
	}
	count := func(query string, want int) {
		t.Helper()
		var n int
		if err := a.Pool.QueryRow(ctx, query).Scan(&n); err != nil || n != want {
			t.Fatalf("%s = %d (%v), want %d", query, n, err, want)
		}
	}
	if _, err := m.UpTo(ctx, 22); err != nil {
		t.Fatal(err)
	}
	count(`SELECT count(*) FROM classes c JOIN class_vocab_sets cs ON cs.class_id = c.id JOIN vocab_sets s ON s.id = cs.vocab_set_id
		JOIN class_sessions x ON x.class_id = c.id AND x.vocab_set_id = s.id
		WHERE c.name = 'Lớp ' || s.title AND cs.progress = 7`, 2)
	// Down with a class of two banks and one without any.
	if _, err := a.Pool.Exec(ctx, `
		INSERT INTO class_vocab_sets (class_id, vocab_set_id, position, progress)
			SELECT c.id, s.id, 2, 3 FROM classes c, vocab_sets s WHERE c.name = 'Lớp A' AND s.slug = 'mig-b';
		INSERT INTO classes (name) VALUES ('Lớp trống')`); err != nil {
		t.Fatal(err)
	}
	if _, err := m.DownTo(ctx, 21); err != nil {
		t.Fatal(err)
	}
	count(`SELECT count(*) FROM classes c JOIN vocab_sets s ON s.id = c.vocab_set_id WHERE c.name = 'Lớp ' || s.title AND c.progress = 7`, 2)
	count(`SELECT count(*) FROM classes`, 3)
	count(`SELECT count(*) FROM class_sessions`, 2)
	if _, err := m.Up(ctx); err != nil {
		t.Fatal(err)
	}
}
