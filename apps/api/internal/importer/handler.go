package importer

import (
	"encoding/json"
	"errors"
	"net/http"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/exam"
	"msnhung/api/internal/httpx"
)

type Handler struct {
	svc   *Service
	exams *exam.Service
}

func NewHandler(svc *Service, exams *exam.Service) *Handler { return &Handler{svc: svc, exams: exams} }

// Create handles POST /v1/imports: the browser has already uploaded every file to S3.
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var in CreateInput
	if !httpx.Decode(w, r, &in) {
		return
	}
	b, err := h.svc.Create(r.Context(), in, principal.From(r.Context()).UserID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, b)
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	books, err := h.svc.List(r.Context())
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"ai_enabled": h.svc.AIEnabled, "books": books})
}

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	b, err := h.svc.Get(r.Context(), id)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, b)
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	if err := h.svc.Delete(r.Context(), id); err != nil {
		h.fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) PublishClean(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	ids, err := h.svc.PublishClean(r.Context(), id, principal.From(r.Context()).UserID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"published": ids})
}

func (h *Handler) GetDraft(w http.ResponseWriter, r *http.Request) {
	h.draftOp(w, r, func(id int64) (Draft, error) { return h.svc.GetDraft(r.Context(), id) })
}

func (h *Handler) SaveDraft(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Draft json.RawMessage `json:"draft"`
		Flags json.RawMessage `json:"flags"`
	}
	h.draftOp(w, r, func(id int64) (Draft, error) {
		if !httpx.Decode(w, r, &in) {
			return Draft{}, errWritten
		}
		return h.svc.Save(r.Context(), id, in.Draft, in.Flags)
	})
}

func (h *Handler) Retry(w http.ResponseWriter, r *http.Request) {
	h.draftOp(w, r, func(id int64) (Draft, error) { return h.svc.Retry(r.Context(), id) })
}

func (h *Handler) AI(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Action string `json:"action"`
	}
	h.draftOp(w, r, func(id int64) (Draft, error) {
		if !httpx.Decode(w, r, &in) {
			return Draft{}, errWritten
		}
		return h.svc.QueueAI(r.Context(), id, in.Action)
	})
}

func (h *Handler) Recrop(w http.ResponseWriter, r *http.Request) {
	var in struct {
		SourceIndex int    `json:"source_index"`
		Box         [4]int `json:"box"`
	}
	h.draftOp(w, r, func(id int64) (Draft, error) {
		if !httpx.Decode(w, r, &in) {
			return Draft{}, errWritten
		}
		return h.svc.Recrop(r.Context(), id, in.SourceIndex, in.Box)
	})
}

// Publish handles POST /v1/import-drafts/{id}/publish → 201 with the new exam (answers included).
func (h *Handler) Publish(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	examID, err := h.svc.Publish(r.Context(), id, principal.From(r.Context()).UserID)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	full, err := h.exams.Get(r.Context(), examID)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, full)
}

// errWritten: the response was already written (bad JSON body).
var errWritten = errors.New("response written")

func (h *Handler) draftOp(w http.ResponseWriter, r *http.Request, op func(id int64) (Draft, error)) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	d, err := op(id)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	var verr ValidationErrors
	switch {
	case errors.Is(err, errWritten):
	case errors.As(err, &verr):
		httpx.ValidationError(w, verr)
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy.")
	case errors.Is(err, ErrBusy):
		httpx.Error(w, http.StatusConflict, "conflict", "Bản nháp đang được xử lý, vui lòng đợi xong rồi thử lại.")
	case errors.Is(err, ErrPublished):
		httpx.Error(w, http.StatusConflict, "conflict", "Bản nháp này đã được đăng thành đề thi.")
	case errors.Is(err, ErrNotReady):
		httpx.Error(w, http.StatusConflict, "conflict", "Bản nháp chưa sẵn sàng (đang lỗi hoặc chưa xử lý xong).")
	case errors.Is(err, ErrAI):
		httpx.Error(w, http.StatusConflict, "conflict", "Chưa cấu hình AI (OPENAI_API_KEY) nên chưa nhập sách hay dùng tính năng AI được.")
	default:
		httpx.Internal(w, r, err)
	}
}
