package attempt

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/exam"
	"msnhung/api/internal/store"
)

// Grace absorbs network latency and the client's auto-submit at 00:00.
const Grace = 2 * time.Minute

// PracticeMinutes is the server deadline of a practice attempt (practice has no visible timer).
const PracticeMinutes = 24 * 60

var (
	ErrNotFound         = errors.New("attempt not found")
	ErrAlreadySubmitted = errors.New("attempt already submitted")
	ErrTimeExpired      = errors.New("attempt deadline passed")
	ErrNotSubmitted     = errors.New("attempt not submitted yet")
	// ErrExamChanged: the teacher edited the exam after the attempt started, so the submitted
	// question ids no longer exist. Grading them would silently score 0.
	ErrExamChanged = errors.New("exam changed during the attempt")
	// ErrBadMode: unknown mode, or practice on a non-TOEIC exam / with no or invalid parts.
	ErrBadMode = errors.New("invalid attempt mode")
)

// StartOptions picks the attempt mode. Practice takes only the chosen TOEIC parts.
type StartOptions struct {
	Mode  string  `json:"mode"`
	Parts []int16 `json:"parts"`
}

type Attempt struct {
	ID         int64     `json:"id"`
	ExamID     int64     `json:"exam_id"`
	Mode       string    `json:"mode"`
	Parts      []int16   `json:"parts"`
	StartedAt  time.Time `json:"started_at"`
	DeadlineAt time.Time `json:"deadline_at"`
}

type Summary struct {
	ID              int64     `json:"id"`
	ExamID          int64     `json:"exam_id"`
	ExamTitle       string    `json:"exam_title"`
	Correct         int32     `json:"correct"`
	Total           int32     `json:"total"`
	StartedAt       time.Time `json:"started_at"`
	SubmittedAt     time.Time `json:"submitted_at"`
	DurationSeconds int64     `json:"duration_seconds"`
}

// Result is a submitted attempt with the full review (answers + explanations).
type Result struct {
	Summary
	Locked       bool            `json:"locked"`         // now for sale and not bought: the score only
	StudentName  *string         `json:"student_name"`   // set when staff read a student's result
	ExamAudioURL *string         `json:"exam_audio_url"` // the exam's whole audio, for replaying parts
	Mode         string          `json:"mode"`
	Parts        []int16         `json:"parts"`
	PartScores   []PartScore     `json:"part_scores"`
	Sections     []ReviewSection `json:"sections"`
}

// ExamAttempts is the teacher's list of who took an exam.
type ExamAttempts struct {
	ExamTitle string        `json:"exam_title"`
	Attempts  []ExamAttempt `json:"attempts"`
}

// ExamAttempt is one student's attempt. Score and duration are nil until it is submitted.
type ExamAttempt struct {
	ID              int64      `json:"id"`
	StudentID       int64      `json:"student_id"`
	StudentName     string     `json:"student_name"`
	StudentEmail    string     `json:"student_email"`
	Mode            string     `json:"mode"`
	Parts           []int16    `json:"parts"`
	Status          string     `json:"status"` // submitted, running, expired
	StartedAt       time.Time  `json:"started_at"`
	SubmittedAt     *time.Time `json:"submitted_at"`
	Correct         *int32     `json:"correct"`
	Total           *int32     `json:"total"`
	DurationSeconds *int64     `json:"duration_seconds"`
}

// PartScore is the score of one TOEIC part.
type PartScore struct {
	Part    int16 `json:"part"`
	Correct int32 `json:"correct"`
	Total   int32 `json:"total"`
}

type ReviewSection struct {
	Passage  *string `json:"passage"`
	AudioURL *string `json:"audio_url"`
	exam.Media
	Transcript string           `json:"transcript"`
	Questions  []ReviewQuestion `json:"questions"`
}

type ReviewQuestion struct {
	ID              int64             `json:"id"`
	Position        int32             `json:"position"`
	Number          int32             `json:"number"` // printed in the book, else the position
	Prompt          string            `json:"prompt"`
	Explanation     string            `json:"explanation"`
	ChosenOptionID  *int64            `json:"chosen_option_id"`
	CorrectOptionID int64             `json:"correct_option_id"`
	IsCorrect       bool              `json:"is_correct"`
	Options         []exam.FullOption `json:"options"`
}

type Answer struct {
	QuestionID int64 `json:"question_id"`
	OptionID   int64 `json:"option_id"`
}

type Service struct {
	pool  *pgxpool.Pool
	q     *store.Queries
	exams *exam.Service
	now   func() time.Time
}

func NewService(pool *pgxpool.Pool, exams *exam.Service) *Service {
	return &Service{pool: pool, q: store.New(pool), exams: exams, now: time.Now}
}

// Start records a new attempt; the deadline is computed by the database clock.
func (s *Service) Start(ctx context.Context, p principal.Principal, examID int64, opt StartOptions) (Attempt, error) {
	e, err := s.exams.Get(ctx, examID)
	if err != nil {
		return Attempt{}, err
	}
	allowed, err := s.exams.CanView(ctx, e.Summary, p)
	if err != nil {
		return Attempt{}, err
	}
	if !allowed {
		return Attempt{}, exam.ErrNotFound
	}
	minutes := e.Minutes
	switch opt.Mode {
	case "", "exam":
		opt.Mode, opt.Parts = "exam", nil
	case "practice":
		if e.Skill != "TOEIC" || len(opt.Parts) == 0 {
			return Attempt{}, ErrBadMode
		}
		for _, p := range opt.Parts {
			if p < 1 || p > 7 {
				return Attempt{}, ErrBadMode
			}
		}
		minutes = PracticeMinutes
	default:
		return Attempt{}, ErrBadMode
	}
	a, err := s.q.CreateAttempt(ctx, store.CreateAttemptParams{
		UserID: p.UserID, ExamID: examID, Minutes: minutes, Mode: opt.Mode, Parts: opt.Parts,
	})
	if err != nil {
		return Attempt{}, err
	}
	return Attempt{ID: a.ID, ExamID: a.ExamID, Mode: a.Mode, Parts: a.Parts, StartedAt: a.StartedAt, DeadlineAt: a.DeadlineAt}, nil
}

// Submit grades an attempt. Only the owner may submit, once, before deadline + Grace.
func (s *Service) Submit(ctx context.Context, p principal.Principal, attemptID int64, answers []Answer) (Result, error) {
	a, err := s.owned(ctx, p.UserID, attemptID)
	if err != nil {
		return Result{}, err
	}
	if a.SubmittedAt != nil {
		return Result{}, ErrAlreadySubmitted
	}
	if s.now().After(a.DeadlineAt.Add(Grace)) {
		return Result{}, ErrTimeExpired
	}
	full, err := s.exams.Get(ctx, a.ExamID)
	if err != nil {
		return Result{}, err
	}

	key := keyOf(full, a.Parts)
	known := make(map[int64]bool, len(key))
	for _, q := range key {
		known[q.ID] = true
	}
	chosen := make(map[int64]int64, len(answers))
	for _, ans := range answers {
		if !known[ans.QuestionID] {
			return Result{}, ErrExamChanged
		}
		chosen[ans.QuestionID] = ans.OptionID
	}
	graded, correct := Grade(key, chosen)

	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		_, err := q.SubmitAttempt(ctx, store.SubmitAttemptParams{ID: a.ID, Correct: ptr(int32(correct)), Total: ptr(int32(len(graded)))})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrAlreadySubmitted // a concurrent submit won
		}
		if err != nil {
			return err
		}
		for _, g := range graded {
			if err := q.CreateAttemptAnswer(ctx, store.CreateAttemptAnswerParams{
				AttemptID: a.ID, QuestionID: g.QuestionID, OptionID: g.OptionID, IsCorrect: g.IsCorrect,
			}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return Result{}, err
	}
	return s.Result(ctx, p, attemptID)
}

// Result returns the review of a submitted attempt. Students read their own, staff read anyone's.
func (s *Service) Result(ctx context.Context, p principal.Principal, attemptID int64) (Result, error) {
	a, err := s.q.GetAttempt(ctx, attemptID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && a.UserID != p.UserID && !p.IsStaff()) {
		return Result{}, ErrNotFound // don't reveal other users' attempts
	}
	if err != nil {
		return Result{}, err
	}
	if a.SubmittedAt == nil {
		return Result{}, ErrNotSubmitted
	}
	full, err := s.exams.Get(ctx, a.ExamID)
	if errors.Is(err, exam.ErrNotFound) {
		full = exam.FullExam{} // exam deleted since: keep the score, no per-question review
	} else if err != nil {
		return Result{}, err
	}
	locked := false
	if full.PriceVND > 0 {
		allowed, err := s.exams.CanView(ctx, full.Summary, p)
		if err != nil {
			return Result{}, err
		}
		if locked = !allowed; locked {
			full = exam.FullExam{}
		}
	}
	rows, err := s.q.ListAttemptAnswers(ctx, a.ID)
	if err != nil {
		return Result{}, err
	}
	byQ := make(map[int64]store.AttemptAnswer, len(rows))
	for _, r := range rows {
		byQ[r.QuestionID] = r
	}

	res := Result{
		Summary: summary(a.ID, a.ExamID, a.ExamTitle, a.Correct, a.Total, a.StartedAt, *a.SubmittedAt),
		Mode:    a.Mode, Parts: a.Parts, PartScores: []PartScore{}, Sections: []ReviewSection{},
		ExamAudioURL: full.AudioURL, Locked: locked,
	}
	if a.UserID != p.UserID {
		res.StudentName = &a.StudentName
	}
	scores := map[int16]*PartScore{}
	for _, sec := range full.Sections {
		if !inParts(sec.Part, a.Parts) {
			continue
		}
		rs := ReviewSection{
			Passage: sec.Passage, AudioURL: sec.AudioURL, Media: sec.Media, Transcript: sec.Transcript,
			Questions: make([]ReviewQuestion, 0, len(sec.Questions)),
		}
		for _, q := range sec.Questions {
			rq := ReviewQuestion{ID: q.ID, Position: q.Position, Number: q.PrintedNumber(), Prompt: q.Prompt, Explanation: q.Explanation, Options: q.Options}
			for _, o := range q.Options {
				if o.IsCorrect {
					rq.CorrectOptionID = o.ID
				}
			}
			if ans, ok := byQ[q.ID]; ok {
				rq.ChosenOptionID = ans.OptionID
				rq.IsCorrect = ans.IsCorrect
			}
			rs.Questions = append(rs.Questions, rq)
			if sec.Part != nil {
				ps := scores[*sec.Part]
				if ps == nil {
					ps = &PartScore{Part: *sec.Part}
					scores[*sec.Part] = ps
				}
				ps.Total++
				if rq.IsCorrect {
					ps.Correct++
				}
			}
		}
		res.Sections = append(res.Sections, rs)
	}
	for _, ps := range scores {
		res.PartScores = append(res.PartScores, *ps)
	}
	slices.SortFunc(res.PartScores, func(x, y PartScore) int { return int(x.Part) - int(y.Part) })
	return res, nil
}

// ListMine returns the caller's submitted attempts, newest first.
func (s *Service) ListMine(ctx context.Context, userID int64) ([]Summary, error) {
	rows, err := s.q.ListUserAttempts(ctx, userID)
	if err != nil {
		return nil, err
	}
	out := make([]Summary, 0, len(rows))
	for _, r := range rows {
		out = append(out, summary(r.ID, r.ExamID, r.ExamTitle, r.Correct, r.Total, r.StartedAt, *r.SubmittedAt))
	}
	return out, nil
}

// ListForExam returns the students' attempts at an exam, newest first (staff only).
func (s *Service) ListForExam(ctx context.Context, examID int64) (ExamAttempts, error) {
	e, err := s.q.GetExam(ctx, examID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ExamAttempts{}, exam.ErrNotFound
	}
	if err != nil {
		return ExamAttempts{}, err
	}
	rows, err := s.q.ListExamAttempts(ctx, examID)
	if err != nil {
		return ExamAttempts{}, err
	}
	out := ExamAttempts{ExamTitle: e.Title, Attempts: make([]ExamAttempt, 0, len(rows))}
	for _, r := range rows {
		a := ExamAttempt{
			ID: r.ID, StudentID: r.StudentID, StudentName: r.StudentName, StudentEmail: r.StudentEmail,
			Mode: r.Mode, Parts: r.Parts, Status: "running", StartedAt: r.StartedAt, SubmittedAt: r.SubmittedAt,
			Correct: r.Correct, Total: r.Total,
		}
		switch {
		case r.SubmittedAt != nil:
			a.Status = "submitted"
			a.DurationSeconds = ptr(int64(r.SubmittedAt.Sub(r.StartedAt).Seconds()))
		case s.now().After(r.DeadlineAt.Add(Grace)):
			a.Status = "expired"
		}
		out.Attempts = append(out.Attempts, a)
	}
	return out, nil
}

func (s *Service) owned(ctx context.Context, userID, attemptID int64) (store.GetAttemptRow, error) {
	a, err := s.q.GetAttempt(ctx, attemptID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && a.UserID != userID) {
		return store.GetAttemptRow{}, ErrNotFound // don't reveal other users' attempts
	}
	return a, err
}

// keyOf builds the answer key. With parts (practice), only sections of those parts count.
func keyOf(full exam.FullExam, parts []int16) []GradeQuestion {
	var key []GradeQuestion
	for _, sec := range full.Sections {
		if !inParts(sec.Part, parts) {
			continue
		}
		for _, q := range sec.Questions {
			gq := GradeQuestion{ID: q.ID}
			for _, o := range q.Options {
				gq.OptionIDs = append(gq.OptionIDs, o.ID)
				if o.IsCorrect {
					gq.CorrectOptionID = o.ID
				}
			}
			key = append(key, gq)
		}
	}
	return key
}

func summary(id, examID int64, title string, correct, total *int32, started, submitted time.Time) Summary {
	return Summary{
		ID: id, ExamID: examID, ExamTitle: title, Correct: deref(correct), Total: deref(total),
		StartedAt: started, SubmittedAt: submitted, DurationSeconds: int64(submitted.Sub(started).Seconds()),
	}
}

// inParts: no parts means every section; otherwise the section's part must be listed.
func inParts(part *int16, parts []int16) bool {
	return len(parts) == 0 || (part != nil && slices.Contains(parts, *part))
}

func ptr[T any](v T) *T { return &v }

func deref(p *int32) int32 {
	if p == nil {
		return 0
	}
	return *p
}
