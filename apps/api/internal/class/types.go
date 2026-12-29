// Package class owns classes: their students, their word bank and the progress of the in-class vocabulary checks.
package class

import (
	"errors"
	"time"

	"msnhung/api/internal/store"
	"msnhung/api/internal/vocab"
)

const defaultBatch = 20

var (
	ErrNotFound      = errors.New("class not found")
	ErrNotStudent    = errors.New("only student accounts can join a class")
	ErrNoDeck        = errors.New("word bank not found")
	ErrProgressRange = errors.New("progress outside the word bank")
	ErrBadRange      = errors.New("check range outside the word bank")
	ErrSkipsWords    = errors.New("normal check starts past the class's progress")
	ErrBadKind       = errors.New("session kind is neither normal nor makeup")
)

// Class is one class as the teacher lists it.
type Class struct {
	ID            int64  `json:"id"`
	Name          string `json:"name"`
	VocabSetID    int64  `json:"vocab_set_id"`
	VocabSetTitle string `json:"vocab_set_title"`
	BatchSize     int    `json:"batch_size"`
	Progress      int    `json:"progress"` // position of the last word checked in class
	WordCount     int    `json:"word_count"`
	MemberCount   int    `json:"member_count"`
	Visit         bool   `json:"visit"` // only in a student's list: a class they visit today, not their own
	Slots         []Slot `json:"slots"` // the weekly timetable, by weekday then start time
}

type Member struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

// Session is one ended in-class check: words From..To, "normal" (moves the progress) or "makeup" (does not).
type Session struct {
	ID      int64     `json:"id"`
	From    int       `json:"from"`
	To      int       `json:"to"`
	Kind    string    `json:"kind"`
	EndedAt time.Time `json:"ended_at"`
}

type Detail struct {
	Class
	JoinCode *string   `json:"join_code"` // nil = joining by code is off
	Members  []Member  `json:"members"`
	Sessions []Session `json:"sessions"`
}

type Input struct {
	Name       string `json:"name"`
	VocabSetID int64  `json:"vocab_set_id"`
	BatchSize  int    `json:"batch_size"` // 0 = 20
	Slots      []Slot `json:"slots"`
}

type Update struct {
	Name       string `json:"name"`
	VocabSetID int64  `json:"vocab_set_id"`
	BatchSize  int    `json:"batch_size"`
	Progress   int    `json:"progress"`
	Slots      []Slot `json:"slots"` // nil (left out) keeps the timetable, [] clears it
}

// SessionInput ends a check of words From..To; Kind is "normal" or "makeup".
type SessionInput struct {
	From int    `json:"from"`
	To   int    `json:"to"`
	Kind string `json:"kind"`
}

// View is a class as its students study it: the whole word bank, in order.
type View struct {
	ID        int64        `json:"id"`
	Name      string       `json:"name"`
	BatchSize int          `json:"batch_size"`
	Progress  int          `json:"progress"`
	Words     []vocab.Word `json:"words"`
}

func fromRow(r store.GetClassRow) Class {
	return Class{
		ID: r.ID, Name: r.Name, VocabSetID: r.VocabSetID, VocabSetTitle: r.VocabSetTitle, BatchSize: int(r.BatchSize),
		Progress: int(r.Progress), WordCount: int(r.WordCount), MemberCount: int(r.MemberCount), Slots: []Slot{},
	}
}
