// Package class owns classes: their students, their word banks and the progress of the in-class vocabulary checks.
package class

import (
	"errors"
	"time"

	"msnhung/api/internal/store"
	"msnhung/api/internal/vocab"
)

const defaultBatch = 20

var (
	ErrNotFound       = errors.New("class not found")
	ErrNotStudent     = errors.New("only student accounts can join a class")
	ErrNoDeck         = errors.New("word bank not found")
	ErrDeckNotInClass = errors.New("the class does not study this word bank")
	ErrProgressRange  = errors.New("progress outside the word bank")
	ErrBadRange       = errors.New("check range outside the word bank")
	ErrSkipsWords     = errors.New("normal check starts past the class's progress")
	ErrBadKind        = errors.New("session kind is neither normal nor makeup")
)

// Class is one class as the teacher lists it.
type Class struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	BatchSize    int    `json:"batch_size"`
	VocabSets    []Deck `json:"vocab_sets"`
	CurrentSetID *int64 `json:"current_set_id"` // the bank to check next, see currentDeck; nil = none, or all done
	MemberCount  int    `json:"member_count"`
	Visit        bool   `json:"visit"` // only in a student's list: a class they visit today, not their own
	Slots        []Slot `json:"slots"` // the weekly timetable, by weekday then start time
}

// Deck is a word bank as one class studies it.
type Deck struct {
	ID        int64  `json:"id"`
	Title     string `json:"title"`
	Level     string `json:"level"`
	WordCount int    `json:"word_count"`
	Progress  int    `json:"progress"` // position of the last word checked in class
}

// currentDeck is the bank the class goes on with: the one of its last normal check, else the first unfinished one.
func currentDeck(decks []Deck, lastChecked int64) *int64 {
	var first *int64
	for _, d := range decks {
		if d.Progress >= d.WordCount {
			continue
		}
		if d.ID == lastChecked {
			return &d.ID
		}
		if first == nil {
			first = &d.ID
		}
	}
	return first
}

type Member struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

// Session is one ended in-class check: words From..To, "normal" (moves the progress) or "makeup" (does not).
type Session struct {
	ID            int64     `json:"id"`
	VocabSetID    *int64    `json:"vocab_set_id"` // nil = the bank was deleted since
	VocabSetTitle *string   `json:"vocab_set_title"`
	From          int       `json:"from"`
	To            int       `json:"to"`
	Kind          string    `json:"kind"`
	EndedAt       time.Time `json:"ended_at"`
}

type Detail struct {
	Class
	JoinCode *string   `json:"join_code"` // nil = joining by code is off
	Members  []Member  `json:"members"`
	Sessions []Session `json:"sessions"`
}

type Input struct {
	Name        string  `json:"name"`
	VocabSetIDs []int64 `json:"vocab_set_ids"` // in the order the class lists them; may be empty
	BatchSize   int     `json:"batch_size"`    // 0 = 20
	Slots       []Slot  `json:"slots"`
}

type Update struct {
	Name        string  `json:"name"`
	VocabSetIDs []int64 `json:"vocab_set_ids"` // nil (left out) keeps the banks; one that stays keeps its mark
	BatchSize   int     `json:"batch_size"`
	Slots       []Slot  `json:"slots"` // nil (left out) keeps the timetable, [] clears it
}

type ProgressInput struct {
	Progress int `json:"progress"`
}

// SessionInput ends a check of words From..To of one bank; Kind is "normal" or "makeup".
type SessionInput struct {
	VocabSetID int64  `json:"vocab_set_id"`
	From       int    `json:"from"`
	To         int    `json:"to"`
	Kind       string `json:"kind"`
}

// View is a class as its students study it; the words come bank by bank (DeckView).
type View struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	BatchSize    int    `json:"batch_size"`
	VocabSets    []Deck `json:"vocab_sets"`
	CurrentSetID *int64 `json:"current_set_id"`
}

// DeckView is every word of one of the class's banks, in order.
type DeckView struct {
	Words []vocab.Word `json:"words"`
}

func fromRow(r store.GetClassRow) Class {
	return Class{
		ID: r.ID, Name: r.Name, BatchSize: int(r.BatchSize), MemberCount: int(r.MemberCount), VocabSets: []Deck{}, Slots: []Slot{},
	}
}
