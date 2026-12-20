package attempt

import (
	"errors"
	"net/http"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/exam"
	"msnhung/api/internal/httpx"
)

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

// Start handles POST /v1/exams/{id}/attempts.
func (h *Handler) Start(w http.ResponseWriter, r *http.Request) {
	examID, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var opt StartOptions
	if r.ContentLength != 0 && !httpx.Decode(w, r, &opt) { // the body is optional: none means "exam" mode
		return
	}
	a, err := h.svc.Start(r.Context(), principal.From(r.Context()).UserID, examID, opt)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, a)
}

type submitRequest struct {
	Answers []Answer `json:"answers"`
}

// Submit handles POST /v1/attempts/{id}/submit.
func (h *Handler) Submit(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var req submitRequest
	if !httpx.Decode(w, r, &req) {
		return
	}
	res, err := h.svc.Submit(r.Context(), principal.From(r.Context()).UserID, id, req.Answers)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

// Get handles GET /v1/attempts/{id} (result + review of a submitted attempt).
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	caller := principal.From(r.Context())
	res, err := h.svc.Result(r.Context(), caller.UserID, id, caller.IsStaff())
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

// ListForExam handles GET /v1/manage/exams/{id}/attempts (staff): who took the exam, with scores.
func (h *Handler) ListForExam(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	res, err := h.svc.ListForExam(r.Context(), id)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, res)
}

// ListMine handles GET /v1/me/attempts.
func (h *Handler) ListMine(w http.ResponseWriter, r *http.Request) {
	list, err := h.svc.ListMine(r.Context(), principal.From(r.Context()).UserID)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, list)
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, exam.ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy đề thi.")
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy bài làm.")
	case errors.Is(err, ErrAlreadySubmitted):
		httpx.Error(w, http.StatusConflict, "conflict", "Bài làm này đã được nộp.")
	case errors.Is(err, ErrNotSubmitted):
		httpx.Error(w, http.StatusConflict, "conflict", "Bài làm chưa được nộp.")
	case errors.Is(err, ErrExamChanged):
		httpx.Error(w, http.StatusConflict, "exam_changed", "Đề vừa được giáo viên cập nhật. Vui lòng làm lại đề.")
	case errors.Is(err, ErrBadMode):
		httpx.ValidationError(w, map[string]string{"mode": "Chế độ Ôn luyện chỉ dùng cho đề TOEIC và cần chọn ít nhất một Part từ 1 đến 7."})
	case errors.Is(err, ErrTimeExpired):
		httpx.Error(w, http.StatusUnprocessableEntity, "time_expired", "Đã hết thời gian làm bài, bài nộp không được chấm.")
	default:
		httpx.Internal(w, r, err)
	}
}
