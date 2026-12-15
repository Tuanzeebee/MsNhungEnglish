package auth

import (
	"strings"
	"testing"
	"time"

	"msnhung/api/internal/auth/principal"
)

func TestPassword(t *testing.T) {
	h, err := HashPassword("đúng-mật-khẩu")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(h, "$argon2id$v=19$") {
		t.Fatalf("unexpected hash format %q", h)
	}
	h2, _ := HashPassword("đúng-mật-khẩu")
	if h == h2 {
		t.Fatal("hashes must be salted")
	}
	tests := []struct {
		name, password, hash string
		want                 bool
		wantErr              bool
	}{
		{"correct", "đúng-mật-khẩu", h, true, false},
		{"wrong", "sai", h, false, false},
		{"garbage hash", "x", "plain", false, true},
		{"bcrypt hash rejected", "x", "$2a$10$abcdefghijklmnopqrstuv", false, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			ok, err := VerifyPassword(tc.password, tc.hash)
			if ok != tc.want || (err != nil) != tc.wantErr {
				t.Fatalf("got (%v, %v), want (%v, err=%v)", ok, err, tc.want, tc.wantErr)
			}
		})
	}
}

func TestAccessToken(t *testing.T) {
	iss := NewIssuer([]byte("test-secret-test-secret-test-secret!"), time.Minute)
	tok, _, err := iss.Issue(principal.Principal{UserID: 42, Role: "teacher"})
	if err != nil {
		t.Fatal(err)
	}
	p, err := iss.Parse(tok)
	if err != nil || p.UserID != 42 || p.Role != "teacher" {
		t.Fatalf("parse = %+v, %v", p, err)
	}

	t.Run("wrong secret", func(t *testing.T) {
		other := NewIssuer([]byte("another-secret-another-secret-12345"), time.Minute)
		if _, err := other.Parse(tok); err == nil {
			t.Fatal("token signed with another secret must be rejected")
		}
	})
	t.Run("expired", func(t *testing.T) {
		later := NewIssuer(iss.secret, time.Minute)
		later.now = func() time.Time { return time.Now().Add(2 * time.Minute) }
		if _, err := later.Parse(tok); err == nil {
			t.Fatal("expired token must be rejected")
		}
	})
	t.Run("tampered", func(t *testing.T) {
		if _, err := iss.Parse(tok + "x"); err == nil {
			t.Fatal("tampered token must be rejected")
		}
	})
	t.Run("alg none", func(t *testing.T) {
		parts := strings.Split(tok, ".")
		none := "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0." + parts[1] + "."
		if _, err := iss.Parse(none); err == nil {
			t.Fatal("alg=none must be rejected")
		}
	})
}

func TestRefreshTokenHash(t *testing.T) {
	raw, hash, err := newRefreshToken()
	if err != nil {
		t.Fatal(err)
	}
	if len(raw) < 40 || string(hashToken(raw)) != string(hash) {
		t.Fatal("refresh token hash must be deterministic over the raw token")
	}
}
