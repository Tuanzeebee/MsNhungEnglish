package vocab

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

var (
	// ErrChanged: a word of the save is not in the bank any more (edited in another tab or by somebody else).
	ErrChanged   = errors.New("word bank changed elsewhere")
	errEmptyDeck = errors.New("a word bank needs at least one word")
)

// DeckDetail is a word bank with its words in order.
type DeckDetail struct {
	DeckSummary
	Words []Word `json:"words"`
}

// WordUpdate is the new text of a word that is already in the bank.
type WordUpdate struct {
	ID int64 `json:"id"`
	WordInput
}

// WordChanges is one save of the teacher's grid.
type WordChanges struct {
	Update []WordUpdate `json:"update"`
	Delete []int64      `json:"delete"`
	Add    []WordInput  `json:"add"`
	// ImportID is the file the added words were read from, 0 = none.
	ImportID int64 `json:"import_id"`
}

func (s *Service) summary(ctx context.Context, id int64) (DeckSummary, error) {
	r, err := s.q.GetDeck(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return DeckSummary{}, ErrNotFound
	}
	return DeckSummary{ID: r.ID, Title: r.Title, Level: r.Level, Public: r.Public, WordCount: int(r.WordCount), ClassCount: int(r.ClassCount)}, err
}

func (s *Service) GetDeck(ctx context.Context, id int64) (DeckDetail, error) {
	sum, err := s.summary(ctx, id)
	if err != nil {
		return DeckDetail{}, err
	}
	words, err := s.WordsOf(ctx, id)
	if err != nil {
		return DeckDetail{}, err
	}
	return DeckDetail{DeckSummary: sum, Words: words}, nil
}

// SaveWords applies one save of the grid. Words that stay keep their id, which students' known words hang on.
// Positions stay 1..N because classes count their progress in them. importID: see useImport.
func (s *Service) SaveWords(ctx context.Context, id int64, update []Word, del []int64, add []Word, importID int64) (DeckDetail, error) {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := store.New(tx)
		if _, err := q.LockDeck(ctx, id); errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		} else if err != nil {
			return err
		}
		if err := useImport(ctx, q, importID); err != nil {
			return err
		}

		touched := make([]int64, 0, len(update)+len(del))
		touched = append(touched, del...)
		for _, w := range update {
			touched = append(touched, w.ID)
		}
		// Counts each word once, so an id sent twice is refused as well.
		if n, err := q.CountWordsOfDeck(ctx, store.CountWordsOfDeckParams{SetID: id, Ids: touched}); err != nil {
			return err
		} else if int(n) != len(touched) {
			return ErrChanged
		}

		last, err := q.MaxWordPosition(ctx, id)
		if err != nil {
			return err
		}
		kept := int(last) - len(del)
		if kept+len(add) == 0 {
			return errEmptyDeck
		}
		if kept+len(add) > MaxRows {
			return errTooMany
		}

		for _, w := range update {
			if err := q.UpdateVocabWord(ctx, store.UpdateVocabWordParams{
				ID: w.ID, Word: w.Word, Ipa: w.IPA, PartOfSpeech: w.PartOfSpeech, Meaning: w.Meaning, Example: w.Example, Family: w.Family,
			}); err != nil {
				return err
			}
		}
		if len(del) > 0 {
			if err := deleteWords(ctx, q, id, del); err != nil {
				return err
			}
		}
		return insertWords(ctx, q, id, kept, add)
	})
	if err != nil {
		return DeckDetail{}, err
	}
	return s.GetDeck(ctx, id)
}

// deleteWords removes words, moves the classes' marks and history back with them, then closes the gaps.
func deleteWords(ctx context.Context, q *store.Queries, setID int64, ids []int64) error {
	if err := q.ShiftClassProgress(ctx, store.ShiftClassProgressParams{SetID: setID, Ids: ids}); err != nil {
		return err
	}
	if err := q.ShiftClassSessions(ctx, store.ShiftClassSessionsParams{SetID: setID, Ids: ids}); err != nil {
		return err
	}
	if err := q.DeleteVocabWords(ctx, store.DeleteVocabWordsParams{SetID: setID, Ids: ids}); err != nil {
		return err
	}
	if err := q.NegateWordPositions(ctx, setID); err != nil {
		return err
	}
	return q.RenumberWords(ctx, setID)
}

// ---- HTTP (teacher) ----

// GetDeckHandler handles GET /v1/manage/vocab-sets/{id}.
func (s *Service) GetDeckHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	d, err := s.GetDeck(r.Context(), id)
	if err != nil {
		failEdit(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

// SaveWordsHandler handles PUT /v1/manage/vocab-sets/{id}/words.
func (s *Service) SaveWordsHandler(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var req WordChanges
	if !httpx.DecodeLimit(w, r, &req, MaxImportBytes) {
		return
	}
	inputs := make([]WordInput, len(req.Update))
	for i, u := range req.Update {
		inputs[i] = u.WordInput
	}
	update, details := validWords(inputs)
	if details == nil {
		for i, u := range req.Update {
			update[i].ID = u.ID
		}
		var add []Word
		if add, details = validWords(req.Add); details == nil {
			d, err := s.SaveWords(r.Context(), id, update, req.Delete, add, req.ImportID)
			if err != nil {
				failEdit(w, r, err)
				return
			}
			httpx.JSON(w, http.StatusOK, d)
			return
		}
	}
	httpx.ValidationError(w, details)
}

func failEdit(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy kho từ.")
	case errors.Is(err, ErrChanged):
		httpx.Error(w, http.StatusConflict, "conflict", "Kho vừa được sửa ở nơi khác, cô tải lại trang rồi sửa lại.")
	case errors.Is(err, errImportGone):
		httpx.Error(w, http.StatusConflict, "conflict", "File này đã được lưu vào kho hoặc đã bỏ, nên không lưu thêm lần nữa. Cô xem lại ở danh sách kho.")
	case errors.Is(err, errEmptyDeck):
		httpx.ValidationError(w, map[string]string{"words": "Kho cần ít nhất 1 từ. Muốn bỏ cả kho thì dùng nút Xóa ở danh sách kho."})
	case errors.Is(err, errTooMany):
		httpx.ValidationError(w, map[string]string{"words": fmt.Sprintf("Một kho có tối đa %d từ.", MaxRows)})
	default:
		httpx.Internal(w, r, err)
	}
}
