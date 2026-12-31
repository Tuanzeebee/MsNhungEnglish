package app

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"msnhung/api/internal/vocab"
)

type deckDetail struct {
	deckSummary
	Words []struct {
		ID      int64  `json:"id"`
		Word    string `json:"word"`
		Meaning string `json:"meaning"`
		Family  string `json:"family"`
	} `json:"words"`
}

func (d deckDetail) ids() []int64 {
	out := make([]int64, len(d.Words))
	for i, w := range d.Words {
		out[i] = w.ID
	}
	return out
}

func (d deckDetail) texts() []string {
	out := make([]string, len(d.Words))
	for i, w := range d.Words {
		out[i] = w.Word
	}
	return out
}

func deckPath(id int64) string { return fmt.Sprintf("/v1/manage/vocab-sets/%d", id) }

func getDeck(t *testing.T, c *client, id int64) deckDetail {
	t.Helper()
	var d deckDetail
	c.json("GET", deckPath(id), nil, 200, &d)
	return d
}

// Editing a bank that classes are half-way through: students keep "known" on what stays, and every class goes on
// from the same word.
func TestEditDeck(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "sua-kho@example.com", "Học sinh")

	classA := createClass(t, teacher, 10)
	deck := classA.VocabSets[0].ID
	var classB classSummary
	teacher.json("POST", "/v1/manage/classes", map[string]any{"name": "[Dữ liệu mẫu] Lớp B", "vocab_set_ids": []int64{deck}}, 201, &classB)
	end := func(class int64, from, to int) {
		t.Helper()
		teacher.json("POST", fmt.Sprintf("/v1/manage/classes/%d/sessions", class), map[string]any{"vocab_set_id": deck, "from": from, "to": to, "kind": "normal"}, 201, nil)
	}
	end(classA.ID, 1, 3)
	end(classA.ID, 4, 5)
	end(classB.ID, 1, 2)

	before := getDeck(t, teacher, deck)
	if before.WordCount != 10 || before.ClassCount != 2 || len(before.Words) != 10 || before.Words[0].Family != "họ" {
		t.Fatalf("deck = %+v", before)
	}
	ids := before.ids()
	student.json("PUT", "/v1/me/known-words", map[string]any{"word_ids": []int64{ids[1], ids[2]}}, 200, nil)

	var got deckDetail
	teacher.json("PUT", deckPath(deck)+"/words", map[string]any{
		"update": []map[string]any{{"id": ids[2], "word": " THREE ", "meaning": "ba"}},
		"delete": []int64{ids[1], ids[4], ids[8]}, // word2, word5, word9
		"add":    []map[string]any{{"word": "new", "meaning": "mới"}},
	}, 200, &got)
	want := []string{"word1", "THREE", "word4", "word6", "word7", "word8", "word10", "new"}
	if !slices.Equal(got.texts(), want) || got.WordCount != 8 || got.Words[1].ID != ids[2] || got.Words[1].Meaning != "ba" {
		t.Fatalf("after the edit = %+v, want %v", got, want)
	}

	rows, err := a.Pool.Query(context.Background(), "SELECT position FROM vocab_words WHERE set_id = $1 ORDER BY position", deck)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for n := 1; rows.Next(); n++ {
		var pos int
		if err := rows.Scan(&pos); err != nil {
			t.Fatal(err)
		}
		if pos != n {
			t.Fatalf("position %d at place %d", pos, n)
		}
	}

	check := func(class int64, progress int, sessions ...[2]int) {
		t.Helper()
		var d classDetail
		teacher.json("GET", fmt.Sprintf("/v1/manage/classes/%d", class), nil, 200, &d)
		var ranges [][2]int
		for _, s := range d.Sessions { // newest first
			ranges = append(ranges, [2]int{s.From, s.To})
		}
		if !slices.Equal(d.marks(), []int{progress}) || !slices.Equal(ranges, sessions) {
			t.Fatalf("class %d: progress %v sessions %v, want %d %v", class, d.marks(), ranges, progress, sessions)
		}
	}
	check(classA.ID, 3, [2]int{3, 3}, [2]int{1, 2})
	check(classB.ID, 1, [2]int{1, 1})

	var known struct {
		WordIDs []int64 `json:"word_ids"`
	}
	student.json("GET", "/v1/me/known-words", nil, 200, &known)
	if !slices.Equal(known.WordIDs, []int64{ids[2]}) {
		t.Fatalf("known words = %v, want only %d", known.WordIDs, ids[2])
	}

	// A range whose words are all gone keeps its line in the history.
	teacher.json("PUT", deckPath(deck)+"/words", map[string]any{"delete": got.ids()[:3]}, 200, nil)
	check(classA.ID, 0, [2]int{1, 1}, [2]int{1, 1})
	check(classB.ID, 0, [2]int{1, 1})
}

func TestEditDeckRefusals(t *testing.T) {
	a, srv := setup(t)
	teacher := teacherClient(t, a, srv.URL)
	student := registerStudent(t, srv.URL, "sua-kho-2@example.com", "Học sinh")
	deck, other := createDeck(t, teacher, 3), createDeck(t, teacher, 1)
	before := getDeck(t, teacher, deck)
	ids, foreign := before.ids(), getDeck(t, teacher, other).ids()[0]
	rename := map[string]any{"id": ids[0], "word": "changed", "meaning": "đổi"}

	for _, tt := range []struct {
		name string
		body map[string]any
		want int
	}{
		{"unknown id next to a good update", map[string]any{"update": []any{rename}, "delete": []int64{999999}}, 409},
		{"a word of another bank", map[string]any{"delete": []int64{foreign}}, 409},
		{"updated and deleted", map[string]any{"update": []any{rename}, "delete": []int64{ids[0]}}, 409},
		{"deleted twice", map[string]any{"delete": []int64{ids[0], ids[0]}}, 409},
		{"nothing left", map[string]any{"delete": ids}, 422},
		{"added without a meaning", map[string]any{"update": []any{rename}, "add": []any{map[string]any{"word": "x", "meaning": " "}}}, 422},
		{"updated to nothing", map[string]any{"update": []any{map[string]any{"id": ids[0], "word": "", "meaning": "x"}}}, 422},
		{"no change at all", map[string]any{}, 200},
	} {
		t.Run(tt.name, func(t *testing.T) {
			teacher.json("PUT", deckPath(deck)+"/words", tt.body, tt.want, nil)
			if now := getDeck(t, teacher, deck); !slices.Equal(now.texts(), before.texts()) || !slices.Equal(now.ids(), ids) {
				t.Fatalf("the bank changed: %+v", now)
			}
		})
	}

	var swapped deckDetail
	teacher.json("PUT", deckPath(deck)+"/words", map[string]any{"delete": ids, "add": sampleWords(1)}, 200, &swapped)
	if swapped.WordCount != 1 || swapped.Words[0].ID == ids[0] {
		t.Fatalf("all words swapped for one = %+v", swapped)
	}

	full := createDeck(t, teacher, vocab.MaxRows)
	teacher.json("PUT", deckPath(full)+"/words", map[string]any{"add": sampleWords(1)}, 422, nil)

	var public []struct {
		ID int64 `json:"id"`
	}
	teacher.json("GET", "/v1/vocab-sets", nil, 200, &public)
	if len(public) == 0 {
		t.Fatal("the seed has no public set to try")
	}
	for _, id := range []int64{public[0].ID, 999999} {
		teacher.json("GET", deckPath(id), nil, 404, nil)
		teacher.json("PUT", deckPath(id)+"/words", map[string]any{"add": sampleWords(1)}, 404, nil)
	}
	student.json("GET", deckPath(deck), nil, 403, nil)
	student.json("PUT", deckPath(deck)+"/words", map[string]any{"delete": ids}, 403, nil)
}
