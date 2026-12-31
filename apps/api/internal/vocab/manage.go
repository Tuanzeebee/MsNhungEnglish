package vocab

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

var (
	ErrNotFound = errors.New("word bank not found")
	ErrInUse    = errors.New("word bank is used by a class")
)

// DeckSummary is one word bank in the teacher's list (the sample sets are not hers to edit, so they
// are left out).
type DeckSummary struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
	Level      string `json:"level"`  // A1 … C2, "" = not set
	Public     bool   `json:"public"` // everybody can study it at /tu-vung
	WordCount  int    `json:"word_count"`
	ClassCount int    `json:"class_count"`
}

// WordInput is a word as the teacher sends it (no id yet).
type WordInput struct {
	Word         string `json:"word"`
	Meaning      string `json:"meaning"`
	IPA          string `json:"ipa"`
	PartOfSpeech string `json:"part_of_speech"`
	Family       string `json:"family"`
	Example      string `json:"example"`
}

func (in WordInput) toWord() Word {
	t := strings.TrimSpace
	return Word{Word: t(in.Word), Meaning: t(in.Meaning), IPA: t(in.IPA), PartOfSpeech: t(in.PartOfSpeech), Family: t(in.Family), Example: t(in.Example)}
}

func inputOf(w Word) WordInput {
	return WordInput{Word: w.Word, Meaning: w.Meaning, IPA: w.IPA, PartOfSpeech: w.PartOfSpeech, Family: w.Family, Example: w.Example}
}

func (s *Service) ListDecks(ctx context.Context) ([]DeckSummary, error) {
	rows, err := s.q.ListDecks(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]DeckSummary, len(rows))
	for i, r := range rows {
		out[i] = DeckSummary{ID: r.ID, Title: r.Title, Level: r.Level, Public: r.Public, WordCount: int(r.WordCount), ClassCount: int(r.ClassCount)}
	}
	return out, nil
}

// CreateDeck stores a word bank, private until the teacher makes it public. importID: see useImport.
func (s *Service) CreateDeck(ctx context.Context, title, level string, words []Word, importID int64) (int64, error) {
	var id int64
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		if err := useImport(ctx, q, importID); err != nil {
			return err
		}
		var err error
		id, err = q.CreateDeck(ctx, store.CreateDeckParams{Slug: fmt.Sprintf("deck-%d", time.Now().UnixNano()), Title: title, Level: level})
		if err != nil {
			return err
		}
		return insertWords(ctx, q, id, 0, words)
	})
	return id, err
}

var errTooMany = fmt.Errorf("a word bank holds at most %d words", MaxRows)

func insertWords(ctx context.Context, q *store.Queries, setID int64, after int, words []Word) error {
	for i, w := range words {
		if err := q.CreateVocabWord(ctx, store.CreateVocabWordParams{
			SetID: setID, Position: int32(after + i + 1), Word: w.Word, Ipa: w.IPA, PartOfSpeech: w.PartOfSpeech,
			Meaning: w.Meaning, Example: w.Example, Family: w.Family,
		}); err != nil {
			return err
		}
	}
	return nil
}

// DeleteDeck removes a word bank no class uses.
func (s *Service) DeleteDeck(ctx context.Context, id int64) error {
	n, err := s.q.CountClassesUsingDeck(ctx, id)
	if err != nil {
		return err
	}
	if n > 0 {
		return ErrInUse
	}
	rows, err := s.q.DeleteDeck(ctx, id)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23503" { // a class took it in the meantime
		return ErrInUse
	}
	if err != nil {
		return err
	}
	if rows == 0 {
		return ErrNotFound
	}
	return nil
}

// WordsOf lists a word bank's words in order.
func (s *Service) WordsOf(ctx context.Context, setID int64) ([]Word, error) {
	rows, err := s.q.ListDeckWords(ctx, setID)
	if err != nil {
		return nil, err
	}
	out := make([]Word, len(rows))
	for i, w := range rows {
		out[i] = Word{ID: w.ID, Word: w.Word, IPA: w.Ipa, PartOfSpeech: w.PartOfSpeech, Meaning: w.Meaning, Example: w.Example, Family: w.Family}
	}
	return out, nil
}

// checkWords converts and validates the words of a save; details is nil when they are fine.
func checkWords(in []WordInput) ([]Word, map[string]string) {
	if len(in) == 0 {
		return nil, map[string]string{"words": "Chưa có từ nào."}
	}
	if len(in) > MaxRows {
		return nil, map[string]string{"words": fmt.Sprintf("Quá %d từ.", MaxRows)}
	}
	return validWords(in)
}

// validWords converts words and checks the text of each; details is nil when they are fine.
func validWords(in []WordInput) ([]Word, map[string]string) {
	words := make([]Word, len(in))
	for i, w := range in {
		words[i] = w.toWord()
		if msg := wordProblem(words[i]); msg != "" {
			return nil, map[string]string{"words": fmt.Sprintf("Từ thứ %d: %s", i+1, msg)}
		}
	}
	return words, nil
}

// ---- HTTP (teacher) ----

// ManageList handles GET /v1/manage/vocab-sets.
func (s *Service) ManageList(w http.ResponseWriter, r *http.Request) {
	decks, err := s.ListDecks(r.Context())
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, decks)
}

type parseInput struct {
	Text string `json:"text"`
}

type parseResult struct {
	Words  []WordInput `json:"words"`
	Errors []RowError  `json:"errors"`
}

// Parse handles POST /v1/manage/vocab-sets/parse: reads a pasted table without saving it.
func (s *Service) Parse(w http.ResponseWriter, r *http.Request) {
	var req parseInput
	if !httpx.DecodeLimit(w, r, &req, MaxImportBytes) {
		return
	}
	words, errs := ParseTable(req.Text)
	out := parseResult{Words: make([]WordInput, len(words)), Errors: errs}
	for i, wd := range words {
		out.Words[i] = inputOf(wd)
	}
	httpx.JSON(w, http.StatusOK, out)
}

// checkInfo trims the title and checks it with the level; details is nil when they are fine.
func checkInfo(title, level string) (string, map[string]string) {
	title = strings.TrimSpace(title)
	if title == "" || utf8.RuneCountInString(title) > 200 {
		return "", map[string]string{"title": "Nhập tên kho từ (tối đa 200 ký tự)."}
	}
	if level != "" && !slices.Contains([]string{"A1", "A2", "B1", "B2", "C1", "C2"}, level) {
		return "", map[string]string{"level": "Trình độ phải là A1, A2, B1, B2, C1, C2 hoặc để trống."}
	}
	return title, nil
}

type deckInput struct {
	Title    string      `json:"title"`
	Level    string      `json:"level"`
	Words    []WordInput `json:"words"`
	ImportID int64       `json:"import_id"`
}

// CreateDeckHandler handles POST /v1/manage/vocab-sets.
func (s *Service) CreateDeckHandler(w http.ResponseWriter, r *http.Request) {
	var req deckInput
	if !httpx.DecodeLimit(w, r, &req, MaxImportBytes) {
		return
	}
	title, details := checkInfo(req.Title, req.Level)
	var words []Word
	if details == nil {
		words, details = checkWords(req.Words)
	}
	if details != nil {
		httpx.ValidationError(w, details)
		return
	}
	id, err := s.CreateDeck(r.Context(), title, req.Level, words, req.ImportID)
	if err != nil {
		failEdit(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]int64{"id": id})
}

type deckInfo struct {
	Title  string `json:"title"`
	Level  string `json:"level"`
	Public bool   `json:"public"`
}

// UpdateDeckHandler handles PUT /v1/manage/vocab-sets/{id}: the name, the level, and who can study it.
func (s *Service) UpdateDeckHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var req deckInfo
	if !httpx.Decode(w, r, &req) {
		return
	}
	title, details := checkInfo(req.Title, req.Level)
	if details != nil {
		httpx.ValidationError(w, details)
		return
	}
	n, err := s.q.UpdateDeck(r.Context(), store.UpdateDeckParams{ID: id, Title: title, Level: req.Level, Public: req.Public})
	if err == nil && n == 0 {
		err = ErrNotFound
	}
	var out DeckSummary
	if err == nil {
		out, err = s.summary(r.Context(), id)
	}
	if err != nil {
		failEdit(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// DeleteDeckHandler handles DELETE /v1/manage/vocab-sets/{id}.
func (s *Service) DeleteDeckHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	switch err := s.DeleteDeck(r.Context(), id); {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy kho từ.")
	case errors.Is(err, ErrInUse):
		httpx.Error(w, http.StatusConflict, "conflict", "Kho từ đang được lớp dùng, không xoá được.")
	case err != nil:
		httpx.Internal(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
