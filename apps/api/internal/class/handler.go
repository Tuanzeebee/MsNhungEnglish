package class

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
)

type Handler struct{ s *Service }

func NewHandler(s *Service) *Handler { return &Handler{s: s} }

// fail maps the service errors to HTTP answers.
func fail(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy lớp.")
	case errors.Is(err, ErrNotStudent):
		httpx.ValidationError(w, map[string]string{"user_id": "Chỉ thêm được tài khoản học sinh."})
	case errors.Is(err, ErrNoDeck):
		httpx.ValidationError(w, map[string]string{"vocab_set_id": "Không tìm thấy kho từ."})
	case errors.Is(err, ErrBadRange):
		httpx.ValidationError(w, map[string]string{"range": "Đoạn từ phải nằm trong kho từ của lớp (từ số nhỏ đến số lớn)."})
	case errors.Is(err, ErrBadKind):
		httpx.ValidationError(w, map[string]string{"kind": "Loại buổi phải là buổi thường hoặc học bù."})
	case errors.Is(err, ErrSkipsWords):
		httpx.ValidationError(w, map[string]string{"range": "Buổi thường phải bắt đầu ngay sau mốc của lớp. Muốn bỏ qua một đoạn thì dùng \"Sửa mốc\"."})
	case errors.Is(err, ErrProgressRange):
		httpx.ValidationError(w, map[string]string{"progress": "Mốc phải nằm trong kho từ của lớp."})
	default:
		httpx.Internal(w, r, err)
	}
}

func checkName(name string) (string, map[string]string) {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > 100 {
		return "", map[string]string{"name": "Nhập tên lớp (tối đa 100 ký tự)."}
	}
	return name, nil
}

func checkBatch(n int, allowZero bool) map[string]string {
	if (n == 0 && allowZero) || (n >= 1 && n <= 200) {
		return nil
	}
	return map[string]string{"batch_size": "Số từ mỗi buổi từ 1 đến 200."}
}

// List handles GET /v1/manage/classes.
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	out, err := h.s.List(r.Context())
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// Create handles POST /v1/manage/classes.
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var in Input
	if !httpx.Decode(w, r, &in) {
		return
	}
	name, details := checkName(in.Name)
	if details == nil {
		details = checkBatch(in.BatchSize, true)
	}
	if details == nil {
		if msg := checkSlots(in.Slots); msg != "" {
			details = map[string]string{"slots": msg}
		}
	}
	if details != nil {
		httpx.ValidationError(w, details)
		return
	}
	in.Name = name
	c, err := h.s.Create(r.Context(), in)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, c)
}

// Get handles GET /v1/manage/classes/{id}.
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	d, err := h.s.Get(r.Context(), id)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, d)
}

// Update handles PUT /v1/manage/classes/{id}.
func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var in Update
	if !httpx.Decode(w, r, &in) {
		return
	}
	name, details := checkName(in.Name)
	if details == nil {
		details = checkBatch(in.BatchSize, false)
	}
	if details == nil {
		if msg := checkSlots(in.Slots); msg != "" {
			details = map[string]string{"slots": msg}
		}
	}
	if details != nil {
		httpx.ValidationError(w, details)
		return
	}
	in.Name = name
	c, err := h.s.Update(r.Context(), id, in)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, c)
}

// Delete handles DELETE /v1/manage/classes/{id}.
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	if err := h.s.Delete(r.Context(), id); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) memberParams(w http.ResponseWriter, r *http.Request) (int64, int64, bool) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return 0, 0, false
	}
	uid, ok := httpx.IDParam(w, r, "uid")
	return id, uid, ok
}

// AddMember handles PUT /v1/manage/classes/{id}/members/{uid}.
func (h *Handler) AddMember(w http.ResponseWriter, r *http.Request) {
	id, uid, ok := h.memberParams(w, r)
	if !ok {
		return
	}
	if err := h.s.AddMember(r.Context(), id, uid); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// RemoveMember handles DELETE /v1/manage/classes/{id}/members/{uid}.
func (h *Handler) RemoveMember(w http.ResponseWriter, r *http.Request) {
	id, uid, ok := h.memberParams(w, r)
	if !ok {
		return
	}
	if err := h.s.RemoveMember(r.Context(), id, uid); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// SearchStudents handles GET /v1/manage/students?q=.
func (h *Handler) SearchStudents(w http.ResponseWriter, r *http.Request) {
	out, err := h.s.SearchStudents(r.Context(), r.URL.Query().Get("q"))
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// EndSession handles POST /v1/manage/classes/{id}/sessions.
func (h *Handler) EndSession(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var in SessionInput
	if !httpx.Decode(w, r, &in) {
		return
	}
	c, err := h.s.EndSession(r.Context(), id, principal.From(r.Context()).UserID, in)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, c)
}

// Mine handles GET /v1/me/classes.
func (h *Handler) Mine(w http.ResponseWriter, r *http.Request) {
	out, err := h.s.Mine(r.Context(), principal.From(r.Context()).UserID, Today())
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, out)
}

// View handles GET /v1/classes/{id}.
func (h *Handler) View(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	v, err := h.s.View(r.Context(), id, principal.From(r.Context()), Today())
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, v)
}
