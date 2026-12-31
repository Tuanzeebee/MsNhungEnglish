// Package vocab serves vocabulary sets and each user's "known words".
package vocab

import (
	"context"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

const maxKnownWords = 20000 // more than one bank holds (MaxRows): a class can have many

type Set struct {
	ID       int64  `json:"id"`
	Slug     string `json:"slug"`
	Title    string `json:"title"`
	Icon     string `json:"icon"`
	Level    string `json:"level"` // A1 … C2, "" = not set
	IsSample bool   `json:"is_sample"`
	Words    []Word `json:"words"`
}

type Word struct {
	ID           int64  `json:"id"`
	Word         string `json:"word"`
	IPA          string `json:"ipa"`
	PartOfSpeech string `json:"part_of_speech"`
	Meaning      string `json:"meaning"`
	Example      string `json:"example"`
	Family       string `json:"family"`
}

// SetInput is used by the seed command.
type SetInput struct {
	Slug  string `json:"slug"`
	Title string `json:"title"`
	Icon  string `json:"icon"`
	Words []Word `json:"words"`
}

type KnownWords struct {
	WordIDs []int64 `json:"word_ids"`
}

type Service struct {
	pool *pgxpool.Pool
	q    *store.Queries
	// AIEnabled: a file can be read (config.AIEnabled).
	AIEnabled bool
}

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool: pool, q: store.New(pool)} }

// List returns the public sets with every word.
// ponytail: one big answer; load the words per set when many large banks are public.
func (s *Service) List(ctx context.Context) ([]Set, error) {
	sets, err := s.q.ListVocabSets(ctx)
	if err != nil {
		return nil, err
	}
	words, err := s.q.ListVocabWords(ctx)
	if err != nil {
		return nil, err
	}
	bySet := map[int64][]Word{}
	for _, w := range words {
		bySet[w.SetID] = append(bySet[w.SetID], Word{ID: w.ID, Word: w.Word, IPA: w.Ipa, PartOfSpeech: w.PartOfSpeech, Meaning: w.Meaning, Example: w.Example, Family: w.Family})
	}
	out := make([]Set, 0, len(sets))
	for _, st := range sets {
		ws := bySet[st.ID]
		if ws == nil {
			ws = []Word{}
		}
		out = append(out, Set{ID: st.ID, Slug: st.Slug, Title: st.Title, Icon: st.Icon, Level: st.Level, IsSample: st.IsSample, Words: ws})
	}
	return out, nil
}

func (s *Service) Known(ctx context.Context, userID int64) ([]int64, error) {
	return s.q.ListKnownWordIDs(ctx, userID)
}

// SetKnown replaces the user's known words. Unknown word ids are ignored. Words that stay known keep the day
// they were learned, which the XP and the streak are counted from.
func (s *Service) SetKnown(ctx context.Context, userID int64, wordIDs []int64) ([]int64, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		if err := q.UnmarkKnownWords(ctx, store.UnmarkKnownWordsParams{UserID: userID, WordIds: wordIDs}); err != nil {
			return err
		}
		return q.AddKnownWords(ctx, store.AddKnownWordsParams{UserID: userID, WordIds: wordIDs})
	})
	if err != nil {
		return nil, err
	}
	return s.Known(ctx, userID)
}

// CreateSetIfMissing inserts a sample set unless one with the same slug exists. Reports whether it inserted.
func (s *Service) CreateSetIfMissing(ctx context.Context, in SetInput, position int32) (bool, error) {
	_, err := s.q.GetVocabSetIDBySlug(ctx, in.Slug)
	if err == nil {
		return false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return false, err
	}
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		id, err := q.CreateVocabSet(ctx, store.CreateVocabSetParams{Slug: in.Slug, Title: in.Title, Icon: in.Icon, Position: position, IsSample: true})
		if err != nil {
			return err
		}
		for i, w := range in.Words {
			if err := q.CreateVocabWord(ctx, store.CreateVocabWordParams{
				SetID: id, Position: int32(i + 1), Word: w.Word, Ipa: w.IPA, PartOfSpeech: w.PartOfSpeech, Meaning: w.Meaning, Example: w.Example, Family: w.Family,
			}); err != nil {
				return err
			}
		}
		return nil
	})
	return err == nil, err
}

// ---- HTTP ----

// ListSets handles GET /v1/vocab-sets.
func (s *Service) ListSets(w http.ResponseWriter, r *http.Request) {
	sets, err := s.List(r.Context())
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, sets)
}

// GetKnown handles GET /v1/me/known-words.
func (s *Service) GetKnown(w http.ResponseWriter, r *http.Request) {
	ids, err := s.Known(r.Context(), principal.From(r.Context()).UserID)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, KnownWords{WordIDs: ids})
}

// PutKnown handles PUT /v1/me/known-words (replaces the whole list).
func (s *Service) PutKnown(w http.ResponseWriter, r *http.Request) {
	var req KnownWords
	if !httpx.Decode(w, r, &req) {
		return
	}
	if len(req.WordIDs) > maxKnownWords {
		httpx.ValidationError(w, map[string]string{"word_ids": "Danh sách từ quá dài."})
		return
	}
	if req.WordIDs == nil {
		req.WordIDs = []int64{}
	}
	ids, err := s.SetKnown(r.Context(), principal.From(r.Context()).UserID, req.WordIDs)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, KnownWords{WordIDs: ids})
}
