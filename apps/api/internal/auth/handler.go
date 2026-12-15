package auth

import (
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"unicode/utf8"

	"msnhung/api/internal/httpx"
	"msnhung/api/internal/user"
)

// Handler serves /v1/auth/*. Browsers get httpOnly cookies; clients sending
// "X-Client: mobile" get the tokens in the JSON body instead.
type Handler struct {
	svc          *Service
	cookieSecure bool
}

func NewHandler(svc *Service, cookieSecure bool) *Handler {
	return &Handler{svc: svc, cookieSecure: cookieSecure}
}

type authResponse struct {
	User   user.User `json:"user"`
	Tokens *Tokens   `json:"tokens,omitempty"`
}

type registerRequest struct {
	Email    string `json:"email"`
	Name     string `json:"name"`
	Password string `json:"password"`
}

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	var req registerRequest
	if !httpx.Decode(w, r, &req) {
		return
	}
	details := map[string]string{}
	if _, err := mail.ParseAddress(req.Email); err != nil || !strings.Contains(req.Email, ".") {
		details["email"] = "Email không hợp lệ."
	}
	if n := utf8.RuneCountInString(strings.TrimSpace(req.Name)); n < 2 || n > 100 {
		details["name"] = "Họ tên cần từ 2 đến 100 ký tự."
	}
	if n := utf8.RuneCountInString(req.Password); n < 8 || n > 128 {
		details["password"] = "Mật khẩu cần từ 8 đến 128 ký tự."
	}
	if len(details) > 0 {
		httpx.ValidationError(w, details)
		return
	}
	u, t, err := h.svc.Register(r.Context(), req.Email, req.Name, req.Password)
	if errors.Is(err, user.ErrEmailTaken) {
		httpx.Error(w, http.StatusConflict, "conflict", "Email này đã được đăng ký.")
		return
	}
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	h.respond(w, r, http.StatusCreated, u, t)
}

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var req loginRequest
	if !httpx.Decode(w, r, &req) {
		return
	}
	u, t, err := h.svc.Login(r.Context(), req.Email, req.Password)
	if errors.Is(err, ErrBadCredentials) {
		httpx.Error(w, http.StatusUnauthorized, "unauthenticated", "Email hoặc mật khẩu không đúng.")
		return
	}
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	h.respond(w, r, http.StatusOK, u, t)
}

func (h *Handler) Refresh(w http.ResponseWriter, r *http.Request) {
	u, t, err := h.svc.Refresh(r.Context(), h.refreshToken(w, r))
	if errors.Is(err, ErrInvalidToken) {
		h.clearCookies(w)
		httpx.Error(w, http.StatusUnauthorized, "unauthenticated", "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.")
		return
	}
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	h.respond(w, r, http.StatusOK, u, t)
}

func (h *Handler) Logout(w http.ResponseWriter, r *http.Request) {
	if err := h.svc.Logout(r.Context(), h.refreshToken(w, r)); err != nil {
		httpx.Internal(w, r, err)
		return
	}
	h.clearCookies(w)
	w.WriteHeader(http.StatusNoContent)
}

// refreshToken reads the token from the JSON body (mobile) or the cookie (web).
func (h *Handler) refreshToken(w http.ResponseWriter, r *http.Request) string {
	if r.ContentLength > 0 {
		var req refreshRequest
		if httpx.Decode(w, r, &req) && req.RefreshToken != "" {
			return req.RefreshToken
		}
	}
	if c, err := r.Cookie(refreshCookie); err == nil {
		return c.Value
	}
	return ""
}

func isMobile(r *http.Request) bool { return strings.EqualFold(r.Header.Get("X-Client"), "mobile") }

func (h *Handler) respond(w http.ResponseWriter, r *http.Request, status int, u user.User, t Tokens) {
	if isMobile(r) {
		httpx.JSON(w, status, authResponse{User: u, Tokens: &t})
		return
	}
	h.setCookie(w, accessCookie, t.AccessToken, t.AccessExpiresAt)
	h.setCookie(w, refreshCookie, t.RefreshToken, t.RefreshExpiresAt)
	httpx.JSON(w, status, authResponse{User: u})
}

func (h *Handler) setCookie(w http.ResponseWriter, name, value string, expires time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: value, Path: "/", Expires: expires,
		MaxAge:   int(time.Until(expires).Seconds()),
		HttpOnly: true, Secure: h.cookieSecure, SameSite: http.SameSiteLaxMode,
	})
}

func (h *Handler) clearCookies(w http.ResponseWriter) {
	for _, name := range []string{accessCookie, refreshCookie} {
		http.SetCookie(w, &http.Cookie{Name: name, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, Secure: h.cookieSecure, SameSite: http.SameSiteLaxMode})
	}
}
