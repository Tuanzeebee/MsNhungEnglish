package exam

import (
	"cmp"
	"context"
	"errors"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/store"
)

var (
	ErrNotFound = errors.New("exam not found")
	// ErrSold: someone bought the exam (or is paying for it), so it must stay.
	ErrSold = errors.New("exam has buyers")
)

type Service struct {
	pool  *pgxpool.Pool
	q     *store.Queries
	Files Files // nil on the command line: no paid exams there
}

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool: pool, q: store.New(pool)} }

// List returns published exams; staff also see unpublished ones. Members-only exams are listed
// only for signed-in callers.
func (s *Service) List(ctx context.Context, includeUnpublished, signedIn bool) ([]Summary, error) {
	rows, err := s.q.ListExams(ctx, store.ListExamsParams{IncludeUnpublished: includeUnpublished, SignedIn: signedIn})
	if err != nil {
		return nil, err
	}
	out := make([]Summary, 0, len(rows))
	for _, r := range rows {
		out = append(out, Summary{
			ID: r.ID, Title: r.Title, Skill: r.Skill, Level: r.Level, Minutes: r.Minutes, Cover: r.Cover,
			Published: r.Published, IsSample: r.IsSample, Visibility: r.Visibility, AudioURL: r.AudioUrl,
			QuestionCount: r.QuestionCount, AttemptCount: r.AttemptCount, CreatedAt: r.CreatedAt,
			PriceVND: r.PriceVnd, SaleBlurb: r.SaleBlurb, HasPDF: r.PdfUrl != nil,
		})
		if !includeUnpublished { // a listing is not where students get files from
			out[len(out)-1].AudioURL = nil
		}
	}
	return out, nil
}

// Get loads an exam with every section, question and option (including answers).
// Callers decide what to expose: use FullExam.Public() for students.
func (s *Service) Get(ctx context.Context, id int64) (FullExam, error) {
	e, err := s.q.GetExam(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return FullExam{}, ErrNotFound
	}
	if err != nil {
		return FullExam{}, err
	}
	sections, err := s.q.ListSectionsByExam(ctx, id)
	if err != nil {
		return FullExam{}, err
	}
	questions, err := s.q.ListQuestionsByExam(ctx, id)
	if err != nil {
		return FullExam{}, err
	}
	options, err := s.q.ListOptionsByExam(ctx, id)
	if err != nil {
		return FullExam{}, err
	}

	optsByQ := map[int64][]FullOption{}
	for _, o := range options {
		optsByQ[o.QuestionID] = append(optsByQ[o.QuestionID], FullOption{ID: o.ID, Content: o.Content, IsCorrect: o.IsCorrect})
	}
	qsBySection := map[int64][]FullQuestion{}
	for _, q := range questions {
		opts := optsByQ[q.ID]
		if opts == nil {
			opts = []FullOption{}
		}
		qsBySection[q.SectionID] = append(qsBySection[q.SectionID], FullQuestion{
			ID: q.ID, Position: q.Position, Number: q.Number, Prompt: q.Prompt, Explanation: q.Explanation, Options: opts,
		})
	}
	full := FullExam{
		Summary: Summary{
			ID: e.ID, Title: e.Title, Skill: e.Skill, Level: e.Level, Minutes: e.Minutes, Cover: e.Cover,
			Published: e.Published, IsSample: e.IsSample, Visibility: e.Visibility, AudioURL: e.AudioUrl,
			QuestionCount: e.QuestionCount, AttemptCount: e.AttemptCount, CreatedAt: e.CreatedAt,
			PriceVND: e.PriceVnd, SaleBlurb: e.SaleBlurb, HasPDF: e.PdfUrl != nil,
		},
		PDFURL:   e.PdfUrl,
		Sections: make([]FullSection, 0, len(sections)),
	}
	for _, sec := range sections {
		qs := qsBySection[sec.ID]
		if qs == nil {
			qs = []FullQuestion{}
		}
		full.Sections = append(full.Sections, FullSection{
			ID: sec.ID, Passage: sec.Passage, AudioURL: sec.AudioUrl, Transcript: sec.Transcript, Questions: qs,
			Media: Media{Part: sec.Part, ImageURLs: sec.ImageUrls, AudioStartMs: sec.AudioStartMs, AudioEndMs: sec.AudioEndMs},
		})
	}
	return full, s.signFiles(ctx, &full)
}

// Create stores a validated exam. createdBy is nil for seed/CLI imports.
func (s *Service) Create(ctx context.Context, in Input, createdBy *int64, sample bool) (int64, error) {
	if err := s.prepareFiles(ctx, &in, nil); err != nil {
		return 0, err
	}
	var id int64
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		var err error
		id, err = q.CreateExam(ctx, store.CreateExamParams{
			Title: in.Title, Skill: in.Skill, Level: in.Level, Minutes: in.Minutes, Cover: in.Cover,
			Published: published(in), IsSample: sample, CreatedBy: createdBy, Visibility: in.Visibility, AudioUrl: in.AudioURL,
			PriceVnd: deref(in.PriceVND), SaleBlurb: in.SaleBlurb, PdfUrl: in.PDFURL,
		})
		if err != nil {
			return err
		}
		return insertContent(ctx, q, id, in)
	})
	return id, err
}

// Update replaces an exam's fields and all of its content.
func (s *Service) Update(ctx context.Context, id int64, in Input) error {
	cur, err := s.q.GetExam(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if in.PriceVND == nil {
		in.PriceVND, in.SaleBlurb, in.PDFURL = &cur.PriceVnd, cur.SaleBlurb, cur.PdfUrl
	}
	if err := s.prepareFiles(ctx, &in, cur.PdfUrl); err != nil { // copies files, so before the transaction
		return err
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		n, err := q.UpdateExam(ctx, store.UpdateExamParams{
			ID: id, Title: in.Title, Skill: in.Skill, Level: in.Level, Minutes: in.Minutes, Cover: in.Cover, Published: published(in),
			Visibility: in.Visibility, AudioUrl: in.AudioURL,
			PriceVnd: *in.PriceVND, SaleBlurb: in.SaleBlurb, PdfUrl: in.PDFURL,
		})
		if err != nil {
			return err
		}
		if n == 0 {
			return ErrNotFound
		}
		// ponytail: replacing questions cascades away per-question answers of past attempts
		// (scores on the attempt row are kept). Version exams if teachers need old reviews.
		if err := q.DeleteExamSections(ctx, id); err != nil {
			return err
		}
		return insertContent(ctx, q, id, in)
	})
}

func (s *Service) Delete(ctx context.Context, id int64) error {
	sold, err := s.q.ExamHasBuyers(ctx, id)
	if err != nil {
		return err
	}
	if sold {
		return ErrSold
	}
	n, err := s.q.SoftDeleteExam(ctx, id)
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// SampleTitles lists titles of seeded sample exams (for idempotent seeding).
func (s *Service) SampleTitles(ctx context.Context) ([]string, error) {
	return s.q.ListSampleExamTitles(ctx)
}

func insertContent(ctx context.Context, q *store.Queries, examID int64, in Input) error {
	numbered := in.numbered()
	pos := int32(0)
	for si, sec := range in.Sections {
		sectionID, err := q.CreateSection(ctx, store.CreateSectionParams{
			ExamID: examID, Position: int32(si + 1), Passage: sec.Passage, AudioUrl: sec.AudioURL,
			Part: sec.Part, ImageUrls: nonNil(sec.ImageURLs), AudioStartMs: sec.AudioStartMs, AudioEndMs: sec.AudioEndMs,
			Transcript: sec.Transcript,
		})
		if err != nil {
			return err
		}
		questions := sec.Questions
		if numbered { // a question added late in the form still goes where the book has it
			questions = slices.SortedStableFunc(slices.Values(questions), func(a, b QuestionInput) int { return cmp.Compare(*a.Number, *b.Number) })
		}
		for _, qu := range questions {
			pos++
			questionID, err := q.CreateQuestion(ctx, store.CreateQuestionParams{
				ExamID: examID, SectionID: sectionID, Position: pos, Number: qu.Number, Prompt: qu.Prompt, Explanation: qu.Explanation,
			})
			if err != nil {
				return err
			}
			for oi, o := range qu.Options {
				if err := q.CreateOption(ctx, store.CreateOptionParams{
					QuestionID: questionID, Position: int32(oi + 1), Content: o.Content, IsCorrect: o.IsCorrect,
				}); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

func deref(p *int64) int64 {
	if p == nil {
		return 0
	}
	return *p
}

func published(in Input) bool { return in.Published == nil || *in.Published }

// nonNil keeps the NOT NULL text[] column happy (a nil slice encodes as SQL NULL).
func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
