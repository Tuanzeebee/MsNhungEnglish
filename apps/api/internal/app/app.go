// Package app wires configuration, services and the HTTP router together.
package app

import (
	"context"
	"io/fs"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/go-chi/httprate"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"msnhung/api/db"
	"msnhung/api/internal/attempt"
	"msnhung/api/internal/auth"
	"msnhung/api/internal/auth/principal"
	"msnhung/api/internal/class"
	"msnhung/api/internal/config"
	"msnhung/api/internal/exam"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/importer"
	"msnhung/api/internal/lead"
	"msnhung/api/internal/progress"
	"msnhung/api/internal/shop"
	"msnhung/api/internal/showcase"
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
	Classes  *class.Service
	Shop     *shop.Service
}

func New(cfg config.Config, pool *pgxpool.Pool) *App {
	issuer := auth.NewIssuer(cfg.JWTSecret, cfg.AccessTTL)
	users := user.NewService(store.New(pool))
	exams := exam.NewService(pool)
	words := vocab.NewService(pool)
	words.AIEnabled = cfg.AIEnabled
	return &App{
		Config:   cfg,
		Pool:     pool,
		Issuer:   issuer,
		Users:    users,
		Auth:     auth.NewService(pool, users, issuer, cfg.RefreshTTL),
		Exams:    exams,
		Attempts: attempt.NewService(pool, exams),
		Vocab:    words,
		Classes:  class.NewService(pool, words),
		Shop:     shop.NewService(pool, cfg),
	}
}

// Router builds the HTTP handler. Every route here must also be in docs/openapi.yaml
// (enforced by openapi_test.go).
func (a *App) Router() (http.Handler, error) {
	uploads, err := storage.NewHandler(a.Config.S3)
	if err != nil {
		return nil, err
	}
	a.Exams.Files = uploads
	authH := auth.NewHandler(a.Auth, a.Config.CookieSecure)
	examH := exam.NewHandler(a.Exams)
	attemptH := attempt.NewHandler(a.Attempts)
	importH := importer.NewHandler(importer.NewService(a.Pool, a.Exams, uploads, a.Config.AIEnabled), a.Exams)
	classH := class.NewHandler(a.Classes)
	shopH := shop.NewHandler(a.Shop)
	leadH := lead.NewHandler(store.New(a.Pool), a.Config.SMTP)
	showcaseH := showcase.NewHandler(store.New(a.Pool), uploads)
	progressH := progress.NewHandler(store.New(a.Pool))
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
		// Per-client-IP limits against form spam (each login/register costs an argon2id hash). A whole class signs
		// in from the center's one Wi-Fi address, so password guessing is limited per account below.
		authLimit := httprate.LimitBy(100, time.Minute, clientIP, httprate.WithLimitHandler(tooMany))
		perAccount := httprate.NewRateLimiter(10, time.Minute, httprate.WithLimitHandler(tooMany))
		authH.LoginLimited = func(w http.ResponseWriter, r *http.Request, email string) bool {
			ip, _ := clientIP(r) // part of the key, so a stranger elsewhere cannot lock an account's owner out
			return perAccount.RespondOnLimit(w, r, ip+" "+email)
		}
		// Against guessing class codes.
		codeLimit := httprate.LimitBy(30, time.Minute, byUser, httprate.WithLimitHandler(tooMany))
		orderLimit := httprate.LimitBy(10, time.Minute, byUser, httprate.WithLimitHandler(tooMany))
		leadLimit := httprate.LimitBy(5, time.Minute, clientIP, httprate.WithLimitHandler(tooMany))
		r.With(authLimit).Post("/auth/register", authH.Register)
		r.With(authLimit).Post("/auth/login", authH.Login)
		r.Post("/auth/refresh", authH.Refresh)
		r.Post("/auth/logout", authH.Logout)

		r.Get("/exams", examH.List)
		r.Get("/exams/{id}", examH.GetPublic)
		r.Get("/vocab-sets", a.Vocab.ListSets)
		r.Get("/showcase", showcaseH.List)
		r.Get("/shop", shopH.Window)
		r.Post("/webhooks/sepay", shopH.SePay) // authenticated by its signature
		r.With(leadLimit).Post("/leads", leadH.Create)

		r.Group(func(r chi.Router) {
			r.Use(signedIn)
			r.Get("/me", a.Users.Me)
			r.Put("/me/look", a.Users.SetLook)
			r.Get("/me/progress", progressH.Get)
			r.Get("/me/attempts", attemptH.ListMine)
			r.Get("/me/known-words", a.Vocab.GetKnown)
			r.Put("/me/known-words", a.Vocab.PutKnown)
			r.Get("/me/classes", classH.Mine)
			r.Get("/classes/{id}", classH.View)
			r.Get("/classes/{id}/vocab-sets/{setId}", classH.ViewDeck)
			r.With(codeLimit).Get("/class-codes/{code}", classH.Invite)
			r.With(codeLimit).Post("/class-codes/{code}/join", classH.Join)
			r.Get("/class-directory", classH.Directory)
			r.Get("/me/class-requests", classH.MyRequests)
			r.Post("/me/class-requests", classH.CreateRequest)
			r.Post("/exams/{id}/attempts", attemptH.Start)
			r.Post("/attempts/{id}/submit", attemptH.Submit)
			r.Get("/attempts/{id}", attemptH.Get)
			r.Post("/shop/quote", shopH.Quote)
			r.With(orderLimit).Post("/orders", shopH.Checkout)
			r.Get("/orders/{code}", shopH.Order)
			r.Get("/me/orders", shopH.Orders)
			r.Get("/me/purchases", shopH.Purchases)
		})

		r.Group(func(r chi.Router) {
			r.Use(staff)
			r.Post("/exams", examH.Create)
			r.Post("/exams/import", examH.Import)
			r.Put("/exams/{id}", examH.Update)
			r.Delete("/exams/{id}", examH.Delete)
			r.Get("/manage/exams/{id}", examH.GetFull)
			r.Get("/manage/exams/{id}/attempts", attemptH.ListForExam)
			r.Post("/uploads/presign", uploads.Presign)

			r.Post("/manage/showcase", showcaseH.Create)
			r.Put("/manage/showcase/order", showcaseH.Order)
			r.Put("/manage/showcase/{id}", showcaseH.Update)
			r.Delete("/manage/showcase/{id}", showcaseH.Delete)

			r.Get("/manage/vocab-sets", a.Vocab.ManageList)
			r.Post("/manage/vocab-sets", a.Vocab.CreateDeckHandler)
			r.Post("/manage/vocab-sets/parse", a.Vocab.Parse)
			r.Get("/manage/vocab-sets/{id}", a.Vocab.GetDeckHandler)
			r.Put("/manage/vocab-sets/{id}", a.Vocab.UpdateDeckHandler)
			r.Put("/manage/vocab-sets/{id}/words", a.Vocab.SaveWordsHandler)
			r.Delete("/manage/vocab-sets/{id}", a.Vocab.DeleteDeckHandler)
			r.Get("/manage/vocab-imports", a.Vocab.ListImports)
			r.Post("/manage/vocab-imports", a.Vocab.CreateImport)
			r.Get("/manage/vocab-imports/{id}", a.Vocab.GetImport)
			r.Delete("/manage/vocab-imports/{id}", a.Vocab.DeleteImport)

			r.Get("/manage/orders", shopH.AllOrders)
			r.Post("/manage/orders/{code}/confirm", shopH.Confirm)
			r.Post("/manage/orders/{code}/refund", shopH.Refund)
			r.Get("/manage/bank-transactions", shopH.Transactions)
			r.Post("/manage/bank-transactions/{id}/resolve", shopH.Resolve)

			r.Get("/manage/students", classH.Students)
			r.Get("/manage/classes", classH.List)
			r.Post("/manage/classes", classH.Create)
			r.Get("/manage/classes/{id}", classH.Get)
			r.Put("/manage/classes/{id}", classH.Update)
			r.Put("/manage/classes/{id}/vocab-sets/{setId}", classH.SetProgress)
			r.Delete("/manage/classes/{id}", classH.Delete)
			r.Post("/manage/classes/{id}/join-code", classH.RenewCode)
			r.Delete("/manage/classes/{id}/join-code", classH.CloseCode)
			r.Post("/manage/classes/{id}/members", classH.AddMembers)
			r.Put("/manage/classes/{id}/members/{uid}", classH.AddMember)
			r.Delete("/manage/classes/{id}/members/{uid}", classH.RemoveMember)
			r.Post("/manage/classes/{id}/sessions", classH.EndSession)
			r.Get("/manage/class-requests", classH.ListRequests)
			r.Post("/manage/class-requests/{id}/approve", classH.Approve)
			r.Post("/manage/class-requests/{id}/reject", classH.Reject)

			r.Get("/imports", importH.List)
			r.Post("/imports", importH.Create)
			r.Get("/imports/{id}", importH.Get)
			r.Delete("/imports/{id}", importH.Delete)
			r.Post("/imports/{id}/publish-clean", importH.PublishClean)
			r.Get("/import-drafts/{id}", importH.GetDraft)
			r.Put("/import-drafts/{id}", importH.SaveDraft)
			r.Post("/import-drafts/{id}/retry", importH.Retry)
			r.Post("/import-drafts/{id}/ai", importH.AI)
			r.Post("/import-drafts/{id}/recrop", importH.Recrop)
			r.Post("/import-drafts/{id}/publish", importH.Publish)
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

// byUser keys rate limits by the signed-in caller.
func byUser(r *http.Request) (string, error) {
	return strconv.FormatInt(principal.From(r.Context()).UserID, 10), nil
}

func tooMany(w http.ResponseWriter, _ *http.Request) {
	httpx.Error(w, http.StatusTooManyRequests, "too_many_requests", "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.")
}

// clientIP keys rate limits by the last X-Forwarded-For entry, else the TCP peer (mobile hits the
// API directly). Earlier entries and X-Real-IP are client-controlled and ignored.
// The Next.js proxy forwards X-Forwarded-For as received, so the last entry is only trustworthy
// when the reverse proxy in front of web sets it to the real client IP (infra/caddy/Caddyfile does).
// Without one, a client can rotate the header to dodge the limit. See README "Triển khai".
func clientIP(r *http.Request) (string, error) {
	if xff := r.Header.Values("X-Forwarded-For"); len(xff) > 0 {
		parts := strings.Split(xff[len(xff)-1], ",")
		if ip := strings.TrimSpace(parts[len(parts)-1]); ip != "" {
			return ip, nil
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr, nil
	}
	return host, nil
}
