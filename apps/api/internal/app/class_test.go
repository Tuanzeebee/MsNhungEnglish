package app

import (
	"fmt"
	"testing"
)

type deckSummary struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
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
	if len(parsed.Words) != 1 || parsed.Words[0]["word"] != "local" || len(parsed.Errors) != 1 || parsed.Errors[0].Row != 3 {
		t.Fatalf("parse = %+v", parsed)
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
	teacher.json("POST", fmt.Sprintf("/v1/manage/vocab-sets/%d/words", created.ID), map[string]any{"words": sampleWords(1)}, 200, &appended)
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
	teacher.json("POST", fmt.Sprintf("/v1/manage/vocab-sets/%d/words", created.ID), map[string]any{"words": sampleWords(1)}, 404, nil)
}
