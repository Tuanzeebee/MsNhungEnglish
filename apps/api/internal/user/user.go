// Package user owns user accounts.
package user

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

const (
	RoleAdmin   = "admin"
	RoleTeacher = "teacher"
	RoleStudent = "student"
)

var (
	ErrNotFound   = errors.New("user not found")
	ErrEmailTaken = errors.New("email already registered")
)

// User is the public view of an account (never includes the password hash).
type User struct {
	ID        int64     `json:"id"`
	Email     string    `json:"email"`
	Name      string    `json:"name"`
	Role      string    `json:"role"`
	CreatedAt time.Time `json:"created_at"`
	Look
}

// Look is how the student wants the web app to look.
type Look struct {
	Theme      string `json:"theme"`
	Background string `json:"background"`
}

// Same lists as the Theme and Background enums in docs/openapi.yaml. "default" = the theme's own picture.
var (
	themes      = []string{"atlas", "orbit", "tide"}
	backgrounds = []string{"default", "atlas", "orbit", "tide", "summit", "whale", "plain", "dawn", "mint", "lavender"}
)

func (l Look) validate() map[string]string {
	details := map[string]string{}
	if !slices.Contains(themes, l.Theme) {
		details["theme"] = "Giao diện không có trong danh sách."
	}
	if !slices.Contains(backgrounds, l.Background) {
		details["background"] = "Hình nền không có trong danh sách."
	}
	return details
}

// Account is a User plus its password hash, for authentication only.
type Account struct {
	User
	PasswordHash string
}

func fromStore(u store.User) Account {
	return Account{
		User: User{
			ID: u.ID, Email: u.Email, Name: u.Name, Role: u.Role, CreatedAt: u.CreatedAt,
			Look: Look{Theme: u.Theme, Background: u.Background},
		},
		PasswordHash: u.PasswordHash,
	}
}

// NormalizeEmail lower-cases and trims an email address.
func NormalizeEmail(email string) string { return strings.ToLower(strings.TrimSpace(email)) }

type Service struct{ q *store.Queries }

func NewService(q *store.Queries) *Service { return &Service{q: q} }

func (s *Service) Create(ctx context.Context, email, name, passwordHash, role string) (User, error) {
	u, err := s.q.CreateUser(ctx, store.CreateUserParams{
		Email: NormalizeEmail(email), Name: strings.TrimSpace(name), PasswordHash: passwordHash, Role: role,
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return User{}, ErrEmailTaken
	}
	if err != nil {
		return User{}, err
	}
	return fromStore(u).User, nil
}

// Upsert creates or updates an account by email (used by the seed command).
func (s *Service) Upsert(ctx context.Context, email, name, passwordHash, role string) (User, error) {
	u, err := s.q.UpsertUserByEmail(ctx, store.UpsertUserByEmailParams{
		Email: NormalizeEmail(email), Name: strings.TrimSpace(name), PasswordHash: passwordHash, Role: role,
	})
	if err != nil {
		return User{}, err
	}
	return fromStore(u).User, nil
}

func (s *Service) ByEmail(ctx context.Context, email string) (Account, error) {
	u, err := s.q.GetUserByEmail(ctx, NormalizeEmail(email))
	if errors.Is(err, pgx.ErrNoRows) {
		return Account{}, ErrNotFound
	}
	return fromStore(u), err
}

func (s *Service) ByID(ctx context.Context, id int64) (User, error) {
	u, err := s.q.GetUserByID(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return fromStore(u).User, err
}

// Me handles GET /v1/me.
func (s *Service) Me(w http.ResponseWriter, r *http.Request) {
	p := principal.From(r.Context())
	u, err := s.ByID(r.Context(), p.UserID)
	if errors.Is(err, ErrNotFound) {
		httpx.Error(w, http.StatusUnauthorized, "unauthenticated", "Phiên đăng nhập không còn hợp lệ.")
		return
	}
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, u)
}

// SetLook handles PUT /v1/me/look.
func (s *Service) SetLook(w http.ResponseWriter, r *http.Request) {
	var look Look
	if !httpx.Decode(w, r, &look) {
		return
	}
	if details := look.validate(); len(details) > 0 {
		httpx.ValidationError(w, details)
		return
	}
	u, err := s.q.SetUserLook(r.Context(), store.SetUserLookParams{
		ID: principal.From(r.Context()).UserID, Theme: look.Theme, Background: look.Background,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusUnauthorized, "unauthenticated", "Phiên đăng nhập không còn hợp lệ.")
		return
	}
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, fromStore(u).User)
}
