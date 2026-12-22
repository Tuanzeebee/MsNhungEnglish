// Package showcase stores what the home page shows about the center: programs, teachers and students' results.
package showcase

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

const (
	maxName  = 100
	maxText  = 500
	maxItems = 1000 // in one reorder
)

var kinds = []string{"program", "teacher", "student"}

// Images is the file store the pictures were uploaded to.
type Images interface {
	IsUploadedImage(url string) bool
	RemoveUpload(ctx context.Context, url string) error
}

// Fields is what staff edit. Which texts are used depends on the kind.
type Fields struct {
	Name        string `json:"name"`
	Subtitle    string `json:"subtitle"`
	ImageURL    string `json:"image_url"` // "" = no picture
	Note        string `json:"note"`
	Achievement string `json:"achievement"`
	Certificate string `json:"certificate"`
	Education   string `json:"education"`
	Experience  string `json:"experience"`
	Score       string `json:"score"`
	Exam        string `json:"exam"`
}

type Item struct {
	ID   int64  `json:"id"`
	Kind string `json:"kind"`
	Fields
}

type createInput struct {
	Kind string `json:"kind"`
	Fields
}

type orderInput struct {
	Kind string  `json:"kind"`
	IDs  []int64 `json:"ids"`
}

type Handler struct {
	q      *store.Queries
	images Images
}

func NewHandler(q *store.Queries, images Images) *Handler { return &Handler{q: q, images: images} }

func fromRow(r store.ShowcaseItem) Item {
	return Item{ID: r.ID, Kind: r.Kind, Fields: Fields{
		Name: r.Name, Subtitle: r.Subtitle, ImageURL: r.ImageUrl, Note: r.Note, Achievement: r.Achievement,
		Certificate: r.Certificate, Education: r.Education, Experience: r.Experience, Score: r.Score, Exam: r.Exam,
	}}
}

// check trims the texts and returns what is wrong. current is the picture the item already has: it may stay
// even when it was not uploaded here (the first programs use stock photos).
func (h *Handler) check(f *Fields, current string) map[string]string {
	errs := map[string]string{}
	for _, s := range []*string{&f.Name, &f.Subtitle, &f.Note, &f.Achievement, &f.Certificate, &f.Education, &f.Experience, &f.Score, &f.Exam} {
		*s = strings.TrimSpace(*s)
		if utf8.RuneCountInString(*s) > maxText {
			errs["text"] = "Mỗi ô tối đa 500 ký tự."
		}
	}
	if n := utf8.RuneCountInString(f.Name); n == 0 || n > maxName {
		errs["name"] = "Tên cần từ 1 đến 100 ký tự."
	}
	if f.ImageURL != "" && f.ImageURL != current && !h.images.IsUploadedImage(f.ImageURL) {
		errs["image_url"] = "Ảnh không hợp lệ, vui lòng tải ảnh lên lại."
	}
	return errs
}

// drop deletes a picture nothing shows any more. Best effort and in the background: the item is already saved.
func (h *Handler) drop(url string) {
	if !h.images.IsUploadedImage(url) {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		used, err := h.q.ShowcaseImageUsed(ctx, url)
		if err == nil && !used {
			err = h.images.RemoveUpload(ctx, url)
		}
		if err != nil {
			slog.Warn("old showcase picture not removed", "url", url, "err", err)
		}
	}()
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy mục này, có thể đã bị xoá.")
		return
	}
	httpx.Internal(w, r, err)
}

func validKind(w http.ResponseWriter, kind string) bool {
	if slices.Contains(kinds, kind) {
		return true
	}
	httpx.ValidationError(w, map[string]string{"kind": "Loại nội dung không hợp lệ."})
	return false
}

// List handles GET /v1/showcase?kind= (public).
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	if !validKind(w, kind) {
		return
	}
	rows, err := h.q.ListShowcase(r.Context(), kind)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	out := make([]Item, len(rows))
	for i, row := range rows {
		out[i] = fromRow(row)
	}
	httpx.JSON(w, http.StatusOK, out)
}

// Create handles POST /v1/manage/showcase.
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var in createInput
	if !httpx.Decode(w, r, &in) || !validKind(w, in.Kind) {
		return
	}
	if errs := h.check(&in.Fields, ""); len(errs) > 0 {
		httpx.ValidationError(w, errs)
		return
	}
	row, err := h.q.CreateShowcaseItem(r.Context(), store.CreateShowcaseItemParams{
		Kind: in.Kind, Name: in.Name, Subtitle: in.Subtitle, ImageUrl: in.ImageURL, Note: in.Note, Achievement: in.Achievement,
		Certificate: in.Certificate, Education: in.Education, Experience: in.Experience, Score: in.Score, Exam: in.Exam,
	})
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusCreated, fromRow(row))
}

// Update handles PUT /v1/manage/showcase/{id}.
func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	var in Fields
	if !httpx.Decode(w, r, &in) {
		return
	}
	old, err := h.q.GetShowcaseItem(r.Context(), id)
	if err != nil {
		fail(w, r, err)
		return
	}
	if errs := h.check(&in, old.ImageUrl); len(errs) > 0 {
		httpx.ValidationError(w, errs)
		return
	}
	row, err := h.q.UpdateShowcaseItem(r.Context(), store.UpdateShowcaseItemParams{
		ID: id, Name: in.Name, Subtitle: in.Subtitle, ImageUrl: in.ImageURL, Note: in.Note, Achievement: in.Achievement,
		Certificate: in.Certificate, Education: in.Education, Experience: in.Experience, Score: in.Score, Exam: in.Exam,
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	if old.ImageUrl != row.ImageUrl {
		h.drop(old.ImageUrl)
	}
	httpx.JSON(w, http.StatusOK, fromRow(row))
}

// Delete handles DELETE /v1/manage/showcase/{id}.
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	id, ok := httpx.IDParam(w, r, "id")
	if !ok {
		return
	}
	url, err := h.q.DeleteShowcaseItem(r.Context(), id)
	if err != nil {
		fail(w, r, err)
		return
	}
	h.drop(url)
	w.WriteHeader(http.StatusNoContent)
}

// Order handles PUT /v1/manage/showcase/order: the ids of one kind, in the order to show them.
func (h *Handler) Order(w http.ResponseWriter, r *http.Request) {
	var in orderInput
	if !httpx.Decode(w, r, &in) || !validKind(w, in.Kind) {
		return
	}
	if len(in.IDs) == 0 || len(in.IDs) > maxItems {
		httpx.ValidationError(w, map[string]string{"ids": "Danh sách thứ tự không hợp lệ."})
		return
	}
	if err := h.q.OrderShowcase(r.Context(), store.OrderShowcaseParams{Kind: in.Kind, Ids: in.IDs}); err != nil {
		httpx.Internal(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
