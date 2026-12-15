package attempt

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/exam"
	"msnhung/api/internal/store"
)

// Grace absorbs network latency and the client's auto-submit at 00:00.
const Grace = 2 * time.Minute

var (
	ErrNotFound         = errors.New("attempt not found")
	ErrAlreadySubmitted = errors.New("attempt already submitted")
	ErrTimeExpired      = errors.New("attempt deadline passed")
	ErrNotSubmitted     = errors.New("attempt not submitted yet")
	// ErrExamChanged: the teacher edited the exam after the attempt started, so the submitted
	// question ids no longer exist. Grading them would silently score 0.
	ErrExamChanged = errors.New("exam changed during the attempt")
)

type Attempt struct {
	ID         int64     `json:"id"`
	ExamID     int64     `json:"exam_id"`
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
	Sections []ReviewSection `json:"sections"`
}

type ReviewSection struct {
	Passage   *string          `json:"passage"`
	AudioURL  *string          `json:"audio_url"`
	Questions []ReviewQuestion `json:"questions"`
}

type ReviewQuestion struct {
	ID              int64             `json:"id"`
	Position        int32             `json:"position"`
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
func (s *Service) Start(ctx context.Context, userID, examID int64) (Attempt, error) {
	e, err := s.exams.Get(ctx, examID)
	if err != nil {
		return Attempt{}, err
	}
	if !e.Published {
		return Attempt{}, exam.ErrNotFound
	}
	a, err := s.q.CreateAttempt(ctx, store.CreateAttemptParams{UserID: userID, ExamID: examID, Minutes: e.Minutes})
	if err != nil {
		return Attempt{}, err
	}
	return Attempt{ID: a.ID, ExamID: a.ExamID, StartedAt: a.StartedAt, DeadlineAt: a.DeadlineAt}, nil
}

// Submit grades an attempt. Only the owner may submit, once, before deadline + Grace.
func (s *Service) Submit(ctx context.Context, userID, attemptID int64, answers []Answer) (Result, error) {
	a, err := s.owned(ctx, userID, attemptID)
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

	key := keyOf(full)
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
	return s.Result(ctx, userID, attemptID)
}

// Result returns the review of a submitted attempt owned by userID.
func (s *Service) Result(ctx context.Context, userID, attemptID int64) (Result, error) {
	a, err := s.owned(ctx, userID, attemptID)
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
	rows, err := s.q.ListAttemptAnswers(ctx, a.ID)
	if err != nil {
		return Result{}, err
	}
	byQ := make(map[int64]store.AttemptAnswer, len(rows))
	for _, r := range rows {
		byQ[r.QuestionID] = r
	}

	res := Result{Summary: summary(a.ID, a.ExamID, a.ExamTitle, a.Correct, a.Total, a.StartedAt, *a.SubmittedAt), Sections: []ReviewSection{}}
	for _, sec := range full.Sections {
		rs := ReviewSection{Passage: sec.Passage, AudioURL: sec.AudioURL, Questions: make([]ReviewQuestion, 0, len(sec.Questions))}
		for _, q := range sec.Questions {
			rq := ReviewQuestion{ID: q.ID, Position: q.Position, Prompt: q.Prompt, Explanation: q.Explanation, Options: q.Options}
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
		}
		res.Sections = append(res.Sections, rs)
	}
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

func (s *Service) owned(ctx context.Context, userID, attemptID int64) (store.GetAttemptRow, error) {
	a, err := s.q.GetAttempt(ctx, attemptID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && a.UserID != userID) {
		return store.GetAttemptRow{}, ErrNotFound // don't reveal other users' attempts
	}
	return a, err
}

func keyOf(full exam.FullExam) []GradeQuestion {
	var key []GradeQuestion
	for _, sec := range full.Sections {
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

func ptr[T any](v T) *T { return &v }

func deref(p *int32) int32 {
	if p == nil {
		return 0
	}
	return *p
}
