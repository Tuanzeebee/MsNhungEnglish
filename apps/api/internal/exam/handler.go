package exam

import (
	"errors"
	"net/http"
	"strings"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
)

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

// List handles GET /v1/exams (published exams; staff also get unpublished ones).
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	caller := principal.From(r.Context())
	list, err := h.svc.List(r.Context(), caller.IsStaff(), caller.UserID != 0)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, list)
}

// GetPublic handles GET /v1/exams/{id}: questions and options only, never answers.
func (h *Handler) GetPublic(w http.ResponseWriter, r *http.Request) {
	full, ok := h.load(w, r)
	if !ok {
		return
	}
	allowed, err := h.svc.CanView(r.Context(), full.Summary, principal.From(r.Context()))
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	if !allowed {
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy đề thi.")
		return
	}
	httpx.JSON(w, http.StatusOK, full.Public())
}

// GetFull handles GET /v1/manage/exams/{id} (staff): includes answers and explanations.
func (h *Handler) GetFull(w http.ResponseWriter, r *http.Request) {
	if full, ok := h.load(w, r); ok {
		httpx.JSON(w, http.StatusOK, full)
	}
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var in Input
	if !httpx.Decode(w, r, &in) || !valid(w, &in) {
		return
	}
	uid := principal.From(r.Context()).UserID
	id, err := h.svc.Create(r.Context(), in, &uid, false)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	h.respondFull(w, r, http.StatusCreated, id)
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var in Input
	if !httpx.Decode(w, r, &in) || !valid(w, &in) {
		return
	}
	if err := h.svc.Update(r.Context(), id, in); err != nil {
		h.fail(w, r, err)
		return
	}
	h.respondFull(w, r, http.StatusOK, id)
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

type importRequest struct {
	Title     string  `json:"title"`
	Skill     string  `json:"skill"`
	Level     string  `json:"level"`
	Minutes   int32   `json:"minutes"`
	Cover     string  `json:"cover"`
	Passage   *string `json:"passage,omitempty"`
	Published *bool   `json:"published,omitempty"`
	Text      string  `json:"text"`
	DryRun    bool    `json:"dry_run"`
}

type importResponse struct {
	Questions []QuestionInput `json:"questions"`
	Errors    []ParseError    `json:"errors"`
	Exam      *FullExam       `json:"exam,omitempty"`
}

// Import handles POST /v1/exams/import: parses the teacher's text format. With dry_run it only
// returns the parsed questions (the web admin uses it to preview "Nhập nhanh").
func (h *Handler) Import(w http.ResponseWriter, r *http.Request) {
	var req importRequest
	if !httpx.Decode(w, r, &req) {
		return
	}
	questions, perrs := ParseText(req.Text)
	if questions == nil {
		questions = []QuestionInput{}
	}
	if perrs == nil {
		perrs = []ParseError{}
	}
	if req.DryRun {
		httpx.JSON(w, http.StatusOK, importResponse{Questions: questions, Errors: perrs})
		return
	}
	if len(perrs) > 0 {
		msgs := make([]string, 0, len(perrs))
		for _, e := range perrs {
			msgs = append(msgs, e.Error())
		}
		httpx.ValidationError(w, map[string]string{"text": strings.Join(msgs, "\n")})
		return
	}
	in := Input{
		Title: req.Title, Skill: req.Skill, Level: req.Level, Minutes: req.Minutes, Cover: req.Cover, Published: req.Published,
		Sections: []SectionInput{{Passage: req.Passage, Questions: questions}},
	}
	if !valid(w, &in) {
		return
	}
	uid := principal.From(r.Context()).UserID
	id, err := h.svc.Create(r.Context(), in, &uid, false)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	full, err := h.svc.Get(r.Context(), id)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, importResponse{Questions: questions, Errors: perrs, Exam: &full})
}

func valid(w http.ResponseWriter, in *Input) bool {
	in.Normalize()
	if errs := in.Validate(); len(errs) > 0 {
		httpx.ValidationError(w, errs)
		return false
	}
	return true
}

func (h *Handler) load(w http.ResponseWriter, r *http.Request) (FullExam, bool) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return FullExam{}, false
	}
	full, err := h.svc.Get(r.Context(), id)
	if err != nil {
		h.fail(w, r, err)
		return FullExam{}, false
	}
	return full, true
}

func (h *Handler) respondFull(w http.ResponseWriter, r *http.Request, status int, id int64) {
	full, err := h.svc.Get(r.Context(), id)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, status, full)
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy đề thi.")
		return
	}
	if errors.Is(err, ErrSold) {
		httpx.Error(w, http.StatusConflict, "conflict", "Đề đã có người mua nên không xóa được. Bạn có thể ngừng bán.")
		return
	}
	var invalid InvalidError
	if errors.As(err, &invalid) {
		httpx.ValidationError(w, invalid)
		return
	}
	httpx.Internal(w, r, err)
}
