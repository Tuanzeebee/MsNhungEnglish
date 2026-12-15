package auth

import (
	"net/http"
	"slices"
	"strings"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
)

const (
	accessCookie  = "access_token"
	refreshCookie = "refresh_token"
)

// Authenticate attaches the caller to the context when a valid access token is present
// (Authorization: Bearer first, then the access_token cookie). It never rejects a request.
func (i *Issuer) Authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := ""
		if h := r.Header.Get("Authorization"); strings.HasPrefix(h, "Bearer ") {
			token = strings.TrimPrefix(h, "Bearer ")
		} else if c, err := r.Cookie(accessCookie); err == nil {
			token = c.Value
		}
		if token != "" {
			if p, err := i.Parse(token); err == nil {
				r = r.WithContext(principal.With(r.Context(), p))
			}
		}
		next.ServeHTTP(w, r)
	})
}

// Require rejects anonymous callers with 401 and, when roles are given, other roles with 403.
func Require(roles ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			p := principal.From(r.Context())
			if p.UserID == 0 {
				httpx.Error(w, http.StatusUnauthorized, "unauthenticated", "Bạn cần đăng nhập để tiếp tục.")
				return
			}
			if len(roles) > 0 && !slices.Contains(roles, p.Role) {
				httpx.Error(w, http.StatusForbidden, "forbidden", "Bạn không có quyền thực hiện thao tác này.")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
