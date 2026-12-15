// Package app wires configuration, services and the HTTP router together.
package app

import (
	"context"
	"io/fs"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"msnhung/api/db"
	"msnhung/api/internal/attempt"
	"msnhung/api/internal/auth"
	"msnhung/api/internal/config"
	"msnhung/api/internal/exam"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/lead"
	"msnhung/api/internal/storage"
	"msnhung/api/internal/store"
	"msnhung/api/internal/user"
	"msnhung/api/internal/vocab"
)

// App holds every service; handlers and CLI commands share it.
type App struct {
	Config   config.Config
	Pool     *pgxpool.Pool
	Issuer   *auth.Issuer
	Users    *user.Service
	Auth     *auth.Service
	Exams    *exam.Service
	Attempts *attempt.Service
	Vocab    *vocab.Service
}

func New(cfg config.Config, pool *pgxpool.Pool) *App {
	issuer := auth.NewIssuer(cfg.JWTSecret, cfg.AccessTTL)
	users := user.NewService(store.New(pool))
	exams := exam.NewService(pool)
	return &App{
		Config:   cfg,
		Pool:     pool,
		Issuer:   issuer,
		Users:    users,
		Auth:     auth.NewService(pool, users, issuer, cfg.RefreshTTL),
		Exams:    exams,
		Attempts: attempt.NewService(pool, exams),
		Vocab:    vocab.NewService(pool),
	}
}

// Router builds the HTTP handler. Every route here must also be in docs/openapi.yaml
// (enforced by openapi_test.go).
func (a *App) Router() (http.Handler, error) {
	uploads, err := storage.NewHandler(a.Config.S3)
	if err != nil {
		return nil, err
	}
	authH := auth.NewHandler(a.Auth, a.Config.CookieSecure)
	examH := exam.NewHandler(a.Exams)
	attemptH := attempt.NewHandler(a.Attempts)
	leadH := lead.NewHandler(store.New(a.Pool), a.Config.SMTP)
	staff := auth.Require(user.RoleTeacher, user.RoleAdmin)
	signedIn := auth.Require()

	r := chi.NewRouter()
	r.Use(middleware.RequestID, httpx.RequestIDHeader, httpx.Logger, middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   a.Config.CORSOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Authorization", "Content-Type", "X-Client", "X-Request-ID"},
		ExposedHeaders:   []string{"X-Request-ID"},
		AllowCredentials: true,
		MaxAge:           600,
	}))
	r.Use(a.Issuer.Authenticate)

	r.Get("/healthz", a.health)

	r.Route("/v1", func(r chi.Router) {
		r.Post("/auth/register", authH.Register)
		r.Post("/auth/login", authH.Login)
		r.Post("/auth/refresh", authH.Refresh)
		r.Post("/auth/logout", authH.Logout)

		r.Get("/exams", examH.List)
		r.Get("/exams/{id}", examH.GetPublic)
		r.Get("/vocab-sets", a.Vocab.ListSets)
		r.Post("/leads", leadH.Create)

		r.Group(func(r chi.Router) {
			r.Use(signedIn)
			r.Get("/me", a.Users.Me)
			r.Get("/me/attempts", attemptH.ListMine)
			r.Get("/me/known-words", a.Vocab.GetKnown)
			r.Put("/me/known-words", a.Vocab.PutKnown)
			r.Post("/exams/{id}/attempts", attemptH.Start)
			r.Post("/attempts/{id}/submit", attemptH.Submit)
			r.Get("/attempts/{id}", attemptH.Get)
		})

		r.Group(func(r chi.Router) {
			r.Use(staff)
			r.Post("/exams", examH.Create)
			r.Post("/exams/import", examH.Import)
			r.Put("/exams/{id}", examH.Update)
			r.Delete("/exams/{id}", examH.Delete)
			r.Get("/manage/exams/{id}", examH.GetFull)
			r.Post("/uploads/presign", uploads.Presign)
		})
	})

	r.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		httpx.Error(w, http.StatusNotFound, "not_found", "Không tìm thấy.")
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		httpx.Error(w, http.StatusMethodNotAllowed, "method_not_allowed", "Phương thức không được hỗ trợ.")
	})
	return r, nil
}

func (a *App) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := a.Pool.Ping(ctx); err != nil {
		httpx.JSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unavailable"})
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// Migrator returns a goose provider over the embedded migrations.
func Migrator(pool *pgxpool.Pool) (*goose.Provider, error) {
	fsys, err := fs.Sub(db.Migrations, "migrations")
	if err != nil {
		return nil, err
	}
	return goose.NewProvider(goose.DialectPostgres, stdlib.OpenDBFromPool(pool), fsys)
}
