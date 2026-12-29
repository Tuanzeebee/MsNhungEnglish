// Command api is the Ms.Nhung English backend.
//
//	api                 start the HTTP server (same as "api serve")
//	api migrate up|down|status|reset
//	api seed            load sample data + teacher account
//	api check-storage   try uploads, public links and the private bucket on the configured S3/R2
//	api healthcheck     exit 0 if the local server answers /healthz (container health checks)
//	api import-exam -title "..." [-skill Grammar] [-level "Cơ bản"] [-minutes 10] file.txt
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"msnhung/api/internal/app"
	"msnhung/api/internal/config"
	"msnhung/api/internal/exam"
	"msnhung/api/internal/storage"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := run(os.Args[1:]); err != nil {
		slog.Error("fatal", "err", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) > 0 && args[0] == "healthcheck" {
		return healthcheck() // used by the distroless image, which has no shell or curl
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return err
	}
	if len(args) > 0 && args[0] == "check-storage" {
		return checkStorage(ctx, cfg)
	}
	pool, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	a := app.New(cfg, pool)

	cmd := "serve"
	if len(args) > 0 {
		cmd, args = args[0], args[1:]
	}
	switch cmd {
	case "serve":
		return serve(ctx, a)
	case "migrate":
		return migrate(ctx, a, args)
	case "seed":
		msg, err := a.Seed(ctx)
		if err == nil {
			fmt.Println(msg)
		}
		return err
	case "import-exam":
		return importExam(ctx, a, args)
	default:
		return fmt.Errorf("unknown command %q (serve, migrate, seed, import-exam, check-storage)", cmd)
	}
}

func serve(ctx context.Context, a *app.App) error {
	handler, err := a.Router()
	if err != nil {
		return err
	}
	srv := &http.Server{
		Addr:              ":" + a.Config.Port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	errCh := make(chan error, 1)
	go func() {
		slog.Info("api listening", "addr", srv.Addr, "env", a.Config.Env)
		errCh <- srv.ListenAndServe()
	}()
	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
	}
	slog.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func checkStorage(ctx context.Context, cfg config.Config) error {
	h, err := storage.NewHandler(cfg.S3)
	if err != nil {
		return err
	}
	return h.Check(ctx, cfg.SiteURL, func(step string, err error) {
		if err != nil {
			fmt.Println("FAIL ", step+":", err)
			return
		}
		fmt.Println("ok   ", step)
	})
}

func healthcheck() error {
	port := os.Getenv("API_PORT")
	if port == "" {
		port = "8080"
	}
	client := http.Client{Timeout: 3 * time.Second}
	res, err := client.Get("http://127.0.0.1:" + port + "/healthz")
	if err != nil {
		return err
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("healthz returned %d", res.StatusCode)
	}
	return nil
}

func migrate(ctx context.Context, a *app.App, args []string) error {
	p, err := app.Migrator(a.Pool)
	if err != nil {
		return err
	}
	sub := "up"
	if len(args) > 0 {
		sub = args[0]
	}
	switch sub {
	case "up":
		res, err := p.Up(ctx)
		for _, r := range res {
			fmt.Println("applied", r.Source.Path)
		}
		return err
	case "down":
		r, err := p.Down(ctx)
		if r != nil {
			fmt.Println("rolled back", r.Source.Path)
		}
		return err
	case "reset":
		res, err := p.DownTo(ctx, 0)
		for _, r := range res {
			fmt.Println("rolled back", r.Source.Path)
		}
		return err
	case "status":
		st, err := p.Status(ctx)
		for _, s := range st {
			fmt.Printf("%-8s %s\n", s.State, s.Source.Path)
		}
		return err
	default:
		return fmt.Errorf("unknown migrate command %q (up, down, status, reset)", sub)
	}
}

func importExam(ctx context.Context, a *app.App, args []string) error {
	fs := flag.NewFlagSet("import-exam", flag.ContinueOnError)
	title := fs.String("title", "", "exam title (required)")
	skill := fs.String("skill", "Grammar", "Grammar | Vocabulary | Reading | Listening | Writing")
	level := fs.String("level", "Cơ bản", "Cơ bản | Trung cấp | Nâng cao")
	minutes := fs.Int("minutes", 10, "time limit in minutes")
	cover := fs.String("cover", "blue", "mint | blue | peach | cream")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() != 1 {
		return errors.New("usage: api import-exam -title \"...\" [flags] file.txt")
	}
	text, err := os.ReadFile(fs.Arg(0))
	if err != nil {
		return err
	}
	questions, perrs := exam.ParseText(string(text))
	for _, e := range perrs {
		fmt.Fprintln(os.Stderr, e.Error())
	}
	if len(perrs) > 0 {
		return fmt.Errorf("%d question block(s) could not be parsed; nothing imported", len(perrs))
	}
	in := exam.Input{
		Title: *title, Skill: *skill, Level: *level, Minutes: int32(*minutes), Cover: *cover,
		Sections: []exam.SectionInput{{Questions: questions}},
	}
	in.Normalize()
	if errs := in.Validate(); len(errs) > 0 {
		return fmt.Errorf("invalid exam: %v", errs)
	}
	id, err := a.Exams.Create(ctx, in, nil, false)
	if err != nil {
		return err
	}
	fmt.Printf("imported exam #%d %q with %d questions\n", id, in.Title, len(questions))
	return nil
}
