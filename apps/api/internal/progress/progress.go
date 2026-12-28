// Package progress turns what a student did (submitted exams, known words) into XP, a level, a streak, today's
// tasks and badges. Nothing is stored: it is all computed from attempts and user_known_words.
package progress

import (
	"net/http"
	"time"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

// The rules, agreed with the center (docs/superpowers/plans/2026-12-28-web-app-ui.md).
const (
	xpPerCorrect = 1 // per correct answer; an exam counts once a day, with that day's best result
	xpPerWord    = 2 // per word, the first time it is marked as known
	levelSize    = 150
	wordsPerDay  = 5
	examsPerDay  = 1
)

// Vietnam has no daylight saving time.
var vietnam = time.FixedZone("Asia/Ho_Chi_Minh", 7*60*60)

type Day struct {
	Date string `json:"date"` // YYYY-MM-DD
	XP   int    `json:"xp"`
}

// Goal is a task or a badge: done when Value reaches Goal.
type Goal struct {
	ID    string `json:"id"`
	Value int    `json:"value"`
	Goal  int    `json:"goal"`
}

type Progress struct {
	XP           int    `json:"xp"`
	Level        int    `json:"level"`
	LevelXP      int    `json:"level_xp"` // XP earned inside the current level
	LevelSize    int    `json:"level_size"`
	Streak       int    `json:"streak"`
	StudiedToday bool   `json:"studied_today"`
	WordCount    int    `json:"word_count"` // words ever learned
	ExamCount    int    `json:"exam_count"` // different exams submitted
	Week         []Day  `json:"week"`       // Monday to Sunday
	Tasks        []Goal `json:"tasks"`
	Badges       []Goal `json:"badges"`
}

// compute is pure. today and the rows' days are dates at midnight UTC, as pgx reads a `date`.
func compute(today time.Time, exams []store.ListExamDaysRow, words []store.ListWordDaysRow) Progress {
	xp := map[string]int{} // a day is present when the student studied, even for 0 XP
	key := func(d time.Time) string { return d.Format(time.DateOnly) }
	p := Progress{LevelSize: levelSize}
	var examsToday, wordsToday int
	different := map[int64]bool{}

	for _, e := range exams {
		xp[key(e.Day)] += int(e.Best) * xpPerCorrect
		different[e.ExamID] = true
		if e.Day.Equal(today) {
			examsToday += int(e.Submissions)
		}
	}
	for _, w := range words {
		xp[key(w.Day)] += int(w.Words) * xpPerWord
		p.WordCount += int(w.Words)
		if w.Day.Equal(today) {
			wordsToday += int(w.Words)
		}
	}
	for _, n := range xp {
		p.XP += n
	}
	p.ExamCount = len(different)
	p.Level = p.XP/levelSize + 1
	p.LevelXP = p.XP % levelSize

	// A streak that reached yesterday is still alive: the student has the rest of today to go on.
	_, p.StudiedToday = xp[key(today)]
	day := today
	if !p.StudiedToday {
		day = day.AddDate(0, 0, -1)
	}
	for {
		if _, ok := xp[key(day)]; !ok {
			break
		}
		p.Streak++
		day = day.AddDate(0, 0, -1)
	}

	monday := today.AddDate(0, 0, -(int(today.Weekday())+6)%7)
	for i := range 7 {
		d := key(monday.AddDate(0, 0, i))
		p.Week = append(p.Week, Day{Date: d, XP: xp[d]})
	}

	kept := 0
	if p.StudiedToday {
		kept = 1
	}
	p.Tasks = []Goal{{"words", wordsToday, wordsPerDay}, {"exam", examsToday, examsPerDay}, {"streak", kept, 1}}
	p.Badges = []Goal{
		{"first_exam", p.ExamCount, 1},
		{"words_50", p.WordCount, 50},
		{"streak_7", longest(xp), 7}, // the best streak ever, so a badge is never lost
		{"exams_10", p.ExamCount, 10},
	}
	return p
}

func longest(days map[string]int) int {
	best := 0
	for k := range days {
		d, _ := time.Parse(time.DateOnly, k)
		if _, ok := days[d.AddDate(0, 0, -1).Format(time.DateOnly)]; ok {
			continue // not the first day of a run
		}
		n := 0
		for ok := true; ok; _, ok = days[d.AddDate(0, 0, n).Format(time.DateOnly)] {
			n++
		}
		best = max(best, n)
	}
	return best
}

type Handler struct{ q *store.Queries }

func NewHandler(q *store.Queries) *Handler { return &Handler{q: q} }

// Get handles GET /v1/me/progress.
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	userID := principal.From(r.Context()).UserID
	exams, err := h.q.ListExamDays(r.Context(), userID)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	words, err := h.q.ListWordDays(r.Context(), userID)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	y, m, d := time.Now().In(vietnam).Date()
	httpx.JSON(w, http.StatusOK, compute(time.Date(y, m, d, 0, 0, 0, 0, time.UTC), exams, words))
}
