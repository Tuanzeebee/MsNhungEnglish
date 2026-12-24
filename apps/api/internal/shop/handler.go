package shop

import (
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
)

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

// Window handles GET /v1/shop.
func (h *Handler) Window(w http.ResponseWriter, r *http.Request) {
	respond(w, r, http.StatusOK)(h.svc.Window(r.Context()))
}

// Quote handles POST /v1/shop/quote.
func (h *Handler) Quote(w http.ResponseWriter, r *http.Request) {
	var c Cart
	if httpx.Decode(w, r, &c) {
		respond(w, r, http.StatusOK)(h.svc.Quote(r.Context(), caller(r), c))
	}
}

// Checkout handles POST /v1/orders.
func (h *Handler) Checkout(w http.ResponseWriter, r *http.Request) {
	var c Cart
	if httpx.Decode(w, r, &c) {
		respond(w, r, http.StatusCreated)(h.svc.Checkout(r.Context(), caller(r), c))
	}
}

// Order handles GET /v1/orders/{code}.
func (h *Handler) Order(w http.ResponseWriter, r *http.Request) {
	respond(w, r, http.StatusOK)(h.svc.Order(r.Context(), caller(r), chi.URLParam(r, "code")))
}

// Orders handles GET /v1/me/orders.
func (h *Handler) Orders(w http.ResponseWriter, r *http.Request) {
	respond(w, r, http.StatusOK)(h.svc.Orders(r.Context(), caller(r)))
}

// Purchases handles GET /v1/me/purchases.
func (h *Handler) Purchases(w http.ResponseWriter, r *http.Request) {
	respond(w, r, http.StatusOK)(h.svc.Purchases(r.Context(), caller(r)))
}

func caller(r *http.Request) int64 { return principal.From(r.Context()).UserID }

// respond writes a service result, or the status its error maps to.
func respond(w http.ResponseWriter, r *http.Request, status int) func(any, error) {
	return func(v any, err error) {
		if err != nil {
			fail(w, r, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		httpx.JSON(w, status, v)
	}
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	var cart CartError
	switch {
	case errors.As(err, &cart):
		httpx.ValidationError(w, cart)
	case errors.Is(err, ErrNotFound):
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy đơn hàng.")
	case errors.Is(err, ErrState):
		httpx.Error(w, http.StatusConflict, "conflict", "Đơn hoặc giao dịch này đã được xử lý, bạn tải lại trang nhé.")
	case errors.Is(err, ErrUnavailable):
		httpx.Error(w, http.StatusServiceUnavailable, "payment_unavailable", "Trang chưa mở bán, bạn quay lại sau nhé.")
	default:
		httpx.Internal(w, r, err)
	}
}
