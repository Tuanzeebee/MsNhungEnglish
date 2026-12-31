package vocab

import (
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

// Import is a vocabulary file the AI reads. The API only queues it: apps/ocr-worker reads it and writes the result.
type Import struct {
	ID        int64     `json:"id"`
	FileName  string    `json:"file_name"`
	Status    string    `json:"status"` // queued | running | ready | failed
	Done      int       `json:"done"`
	Total     int       `json:"total"` // 0 = not opened yet
	WordCount int       `json:"word_count"`
	Error     *string   `json:"error"`
	CreatedAt time.Time `json:"created_at"`
}

// ImportDetail adds what was read, as the worker wrote it.
type ImportDetail struct {
	Import
	Words json.RawMessage `json:"words"` // [{word, meaning, family, part_of_speech, ipa, example, ai: [field]}]
	Notes json.RawMessage `json:"notes"` // [string]
}

type importList struct {
	AIEnabled bool     `json:"ai_enabled"`
	Imports   []Import `json:"imports"`
}

type importInput struct {
	FileName string `json:"file_name"`
	Key      string `json:"key"`
}

// importKey matches the keys storage.Presign gives to PDF and Word files.
var importKey = regexp.MustCompile(`^uploads/\d{4}/\d{2}/[0-9a-f]{24}\.(pdf|docx)$`)

// ListImports handles GET /v1/manage/vocab-imports.
func (s *Service) ListImports(w http.ResponseWriter, r *http.Request) {
	rows, err := s.q.ListVocabImports(r.Context())
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	out := importList{AIEnabled: s.AIEnabled, Imports: make([]Import, len(rows))}
	for i, m := range rows {
		out.Imports[i] = Import{ID: m.ID, FileName: m.FileName, Status: m.Status, Done: int(m.Done), Total: int(m.Total),
			WordCount: int(m.WordCount), Error: m.Error, CreatedAt: m.CreatedAt}
	}
	httpx.JSON(w, http.StatusOK, out)
}

// CreateImport handles POST /v1/manage/vocab-imports: queues an uploaded file.
func (s *Service) CreateImport(w http.ResponseWriter, r *http.Request) {
	var req importInput
	if !httpx.Decode(w, r, &req) {
		return
	}
	if !s.AIEnabled {
		httpx.Error(w, http.StatusConflict, "conflict", "Chưa cài khóa AI nên chưa đọc file được. Cô vẫn gõ tay hoặc nhập .csv được.")
		return
	}
	name := strings.TrimSpace(req.FileName)
	if name == "" || utf8.RuneCountInString(name) > 255 {
		httpx.ValidationError(w, map[string]string{"file_name": "Tên file trống hoặc quá dài."})
		return
	}
	if !importKey.MatchString(req.Key) {
		httpx.ValidationError(w, map[string]string{"key": "Chỉ đọc được file PDF hoặc Word (.docx) vừa tải lên."})
		return
	}
	by := principal.From(r.Context()).UserID
	m, err := s.q.CreateVocabImport(r.Context(), store.CreateVocabImportParams{FileName: name, FileKey: req.Key, CreatedBy: &by})
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, Import{ID: m.ID, FileName: m.FileName, Status: m.Status, CreatedAt: m.CreatedAt})
}

// GetImport handles GET /v1/manage/vocab-imports/{id}.
func (s *Service) GetImport(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	m, err := s.q.GetVocabImport(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		importNotFound(w)
		return
	}
	var words []json.RawMessage
	if err == nil {
		err = json.Unmarshal(m.Words, &words)
	}
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, ImportDetail{
		Import: Import{ID: m.ID, FileName: m.FileName, Status: m.Status, Done: int(m.Done), Total: int(m.Total),
			WordCount: len(words), Error: m.Error, CreatedAt: m.CreatedAt},
		Words: m.Words, Notes: m.Notes,
	})
}

// DeleteImport handles DELETE /v1/manage/vocab-imports/{id}: cancels or drops it. A worker that is reading the file
// stops at its next heartbeat.
func (s *Service) DeleteImport(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	n, err := s.q.DeleteVocabImport(r.Context(), id)
	switch {
	case err != nil:
		httpx.Internal(w, r, err)
	case n == 0:
		importNotFound(w)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func importNotFound(w http.ResponseWriter) {
	httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy file này. Có thể file đã được lưu vào kho hoặc đã bỏ.")
}
