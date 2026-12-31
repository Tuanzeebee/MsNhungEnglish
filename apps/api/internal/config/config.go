// Package config reads settings from environment variables, with defaults for local dev.
package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Env          string
	Port         string
	DatabaseURL  string
	JWTSecret    []byte
	AccessTTL    time.Duration
	RefreshTTL   time.Duration
	CORSOrigins  []string
	CookieSecure bool
	S3           S3
	SMTP         SMTP
	SePay        SePay
	SiteURL      string // for links in emails
	Seed         Seed
	// AIEnabled: OPENAI_API_KEY is set. Only the ocr-worker calls the model; the API just refuses imports
	// and hides the AI buttons without it.
	AIEnabled bool
}

type S3 struct {
	Endpoint, AccessKey, SecretKey, Bucket, PublicURL string
	// InternalEndpoint is how the API itself reaches S3 (Get/Put); defaults to Endpoint. In dev the
	// browser-facing Endpoint (localhost:9000) is not reachable from inside the api container.
	InternalEndpoint string
	// PrivateBucket holds the files of exams for sale. It must not be publicly readable.
	PrivateBucket string
	UseSSL        bool
}

// SePay reports transfers into the center's bank account (docs/thanh-toan-sepay.md).
type SePay struct {
	Secret  string // signs the webhook
	Account string // the account (or virtual account) students pay into
	Bank    string // VietQR name or code of the bank: MBBank, VCB…
	// AccountName is shown next to the QR. ContentPrefix is the TKP code some virtual accounts need in the transfer text.
	AccountName, ContentPrefix string
}

// Enabled: exams can be sold. Without the secret no payment could be confirmed.
func (s SePay) Enabled() bool { return s.Secret != "" && s.Account != "" && s.Bank != "" }

type SMTP struct {
	Host, Port, From, LeadNotifyTo string
	// User and Password are empty for servers without a login (Mailpit in dev).
	User, Password string
}

type Seed struct {
	TeacherEmail, TeacherName, TeacherPassword string
}

func (c Config) IsProduction() bool { return c.Env == "production" }

func Load() (Config, error) {
	c := Config{
		Env:          env("APP_ENV", "development"),
		Port:         env("API_PORT", "8080"),
		DatabaseURL:  os.Getenv("DATABASE_URL"),
		JWTSecret:    []byte(os.Getenv("JWT_SECRET")),
		AccessTTL:    duration("ACCESS_TOKEN_TTL", 15*time.Minute),
		RefreshTTL:   duration("REFRESH_TOKEN_TTL", 30*24*time.Hour),
		CORSOrigins:  list(env("CORS_ORIGINS", "http://localhost:3000,http://localhost:8081")),
		CookieSecure: boolean("COOKIE_SECURE", false),
		S3: S3{
			Endpoint:  env("S3_ENDPOINT", "localhost:9000"),
			AccessKey: os.Getenv("S3_ACCESS_KEY"),
			SecretKey: os.Getenv("S3_SECRET_KEY"),
			Bucket:    env("S3_BUCKET", "msnhung"),
			PublicURL: env("S3_PUBLIC_URL", "http://localhost:9000/msnhung"),
			UseSSL:    boolean("S3_USE_SSL", false),
			// Not "msnhung-…": a prefix rule for the public bucket must never match this one.
			PrivateBucket: env("S3_PRIVATE_BUCKET", "private-msnhung"),
		},
		AIEnabled: os.Getenv("OPENAI_API_KEY") != "",
		SMTP: SMTP{
			Host:         os.Getenv("SMTP_HOST"),
			Port:         env("SMTP_PORT", "1025"),
			From:         env("MAIL_FROM", "no-reply@msnhungenglish.com"),
			LeadNotifyTo: os.Getenv("LEAD_NOTIFY_EMAIL"),
			User:         os.Getenv("SMTP_USER"),
			Password:     os.Getenv("SMTP_PASSWORD"),
		},
		SiteURL: strings.TrimSuffix(env("PUBLIC_SITE_URL", "http://localhost:3000"), "/"),
		SePay: SePay{
			Secret:        env("SEPAY_WEBHOOK_SECRET", ""),
			Account:       env("SEPAY_ACCOUNT", ""),
			Bank:          env("SEPAY_BANK", ""),
			AccountName:   env("SEPAY_ACCOUNT_NAME", ""),
			ContentPrefix: env("SEPAY_CONTENT_PREFIX", ""),
		},
		Seed: Seed{
			TeacherEmail:    env("SEED_TEACHER_EMAIL", "co.nhung@example.com"),
			TeacherName:     env("SEED_TEACHER_NAME", "Cô Nhung"),
			TeacherPassword: os.Getenv("SEED_TEACHER_PASSWORD"),
		},
	}

	c.S3.InternalEndpoint = env("S3_INTERNAL_ENDPOINT", c.S3.Endpoint)

	if c.DatabaseURL == "" {
		return c, errors.New("DATABASE_URL is required")
	}
	// No built-in fallback secret: a missing or misspelled APP_ENV must never leave the API signing
	// tokens with a value anyone can read in the repo.
	if len(c.JWTSecret) < 32 {
		return c, errors.New("JWT_SECRET must be at least 32 characters (dev value: see .env.example)")
	}
	if c.IsProduction() && strings.Contains(string(c.JWTSecret), "dev-only") {
		return c, errors.New("JWT_SECRET is the public dev value from .env.example; set a random secret")
	}
	if c.IsProduction() {
		c.CookieSecure = true
	}
	return c, nil
}

func env(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func duration(key string, def time.Duration) time.Duration {
	if d, err := time.ParseDuration(os.Getenv(key)); err == nil && d > 0 {
		return d
	}
	return def
}

func boolean(key string, def bool) bool {
	if b, err := strconv.ParseBool(os.Getenv(key)); err == nil {
		return b
	}
	return def
}

func list(s string) []string {
	var out []string
	for _, p := range strings.Split(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}
