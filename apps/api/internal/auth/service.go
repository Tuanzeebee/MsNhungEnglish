// Package auth handles registration, login, access tokens and rotating refresh tokens.
package auth

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/store"
	"msnhung/api/internal/user"
)

var ErrBadCredentials = errors.New("bad credentials")

// ErrRefreshRace: the token was rotated moments ago by a concurrent request (two tabs, or two
// API calls that both hit 401). The other request already got the new pair, so this one just fails
// without treating the token as stolen.
var ErrRefreshRace = errors.New("refresh token rotated concurrently")

// RotationGrace is how long a just-rotated refresh token is answered with ErrRefreshRace instead
// of reuse detection.
const RotationGrace = 30 * time.Second

// Tokens is a freshly issued access/refresh pair.
type Tokens struct {
	AccessToken      string    `json:"access_token"`
	AccessExpiresAt  time.Time `json:"access_expires_at"`
	RefreshToken     string    `json:"refresh_token"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`
}

type Service struct {
	pool       *pgxpool.Pool
	users      *user.Service
	issuer     *Issuer
	refreshTTL time.Duration
}

func NewService(pool *pgxpool.Pool, users *user.Service, issuer *Issuer, refreshTTL time.Duration) *Service {
	return &Service{pool: pool, users: users, issuer: issuer, refreshTTL: refreshTTL}
}

// Register creates a student account and signs it in.
func (s *Service) Register(ctx context.Context, email, name, password string) (user.User, Tokens, error) {
	hash, err := HashPassword(password)
	if err != nil {
		return user.User{}, Tokens{}, err
	}
	u, err := s.users.Create(ctx, email, name, hash, user.RoleStudent)
	if err != nil {
		return user.User{}, Tokens{}, err
	}
	t, err := s.issue(ctx, store.New(s.pool), u)
	return u, t, err
}

func (s *Service) Login(ctx context.Context, email, password string) (user.User, Tokens, error) {
	acc, err := s.users.ByEmail(ctx, email)
	if errors.Is(err, user.ErrNotFound) {
		// Spend the same time as a real check so response timing doesn't reveal which emails exist.
		_, _ = VerifyPassword(password, dummyHash)
		return user.User{}, Tokens{}, ErrBadCredentials
	}
	if err != nil {
		return user.User{}, Tokens{}, err
	}
	ok, err := VerifyPassword(password, acc.PasswordHash)
	if err != nil || !ok {
		return user.User{}, Tokens{}, ErrBadCredentials
	}
	t, err := s.issue(ctx, store.New(s.pool), acc.User)
	return acc.User, t, err
}

// Refresh rotates a refresh token: the old one is revoked and a new pair is issued.
// Presenting an already-revoked token means it leaked, so every session of that user is revoked.
func (s *Service) Refresh(ctx context.Context, raw string) (user.User, Tokens, error) {
	if raw == "" {
		return user.User{}, Tokens{}, ErrInvalidToken
	}
	q := store.New(s.pool)
	rt, err := q.GetRefreshToken(ctx, hashToken(raw))
	if errors.Is(err, pgx.ErrNoRows) {
		return user.User{}, Tokens{}, ErrInvalidToken
	}
	if err != nil {
		return user.User{}, Tokens{}, err
	}
	if rt.RevokedAt != nil {
		if time.Since(*rt.RevokedAt) < RotationGrace {
			return user.User{}, Tokens{}, ErrRefreshRace
		}
		if err := q.RevokeUserRefreshTokens(ctx, rt.UserID); err != nil {
			return user.User{}, Tokens{}, err
		}
		return user.User{}, Tokens{}, ErrInvalidToken
	}
	if time.Now().After(rt.ExpiresAt) {
		return user.User{}, Tokens{}, ErrInvalidToken
	}

	u, err := s.users.ByID(ctx, rt.UserID)
	if err != nil {
		return user.User{}, Tokens{}, ErrInvalidToken
	}
	var t Tokens
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		qtx := store.New(tx)
		n, err := qtx.RevokeRefreshToken(ctx, rt.ID)
		if err != nil {
			return err
		}
		if n == 0 { // lost a race with a concurrent refresh using the same token
			return ErrRefreshRace
		}
		t, err = s.issue(ctx, qtx, u)
		return err
	})
	return u, t, err
}

// Logout revokes the given refresh token (no error if it is unknown).
func (s *Service) Logout(ctx context.Context, raw string) error {
	if raw == "" {
		return nil
	}
	q := store.New(s.pool)
	rt, err := q.GetRefreshToken(ctx, hashToken(raw))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = q.RevokeRefreshToken(ctx, rt.ID)
	return err
}

func (s *Service) issue(ctx context.Context, q *store.Queries, u user.User) (Tokens, error) {
	access, accessExp, err := s.issuer.Issue(principal.Principal{UserID: u.ID, Role: u.Role})
	if err != nil {
		return Tokens{}, err
	}
	raw, hash, err := newRefreshToken()
	if err != nil {
		return Tokens{}, err
	}
	refreshExp := time.Now().Add(s.refreshTTL)
	if err := q.CreateRefreshToken(ctx, store.CreateRefreshTokenParams{UserID: u.ID, TokenHash: hash, ExpiresAt: refreshExp}); err != nil {
		return Tokens{}, err
	}
	return Tokens{AccessToken: access, AccessExpiresAt: accessExp, RefreshToken: raw, RefreshExpiresAt: refreshExp}, nil
}

// dummyHash is a valid argon2id hash of a random string, used to equalise login timing.
var dummyHash = func() string {
	h, err := HashPassword("timing-equaliser")
	if err != nil {
		panic(err)
	}
	return h
}()
