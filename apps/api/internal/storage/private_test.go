package storage

import (
	"context"
	"errors"
	"strings"
	"testing"

	"msnhung/api/internal/config"
)

// Signing is offline, so none of this needs a running S3.
func TestPrivateURLs(t *testing.T) {
	ctx := context.Background()
	h, err := NewHandler(config.S3{
		Endpoint: "files.test:9000", AccessKey: "key", SecretKey: "secret",
		Bucket: "msnhung", PrivateBucket: "private-msnhung", PublicURL: "http://files.test:9000/msnhung",
	})
	if err != nil {
		t.Fatal(err)
	}
	const (
		private = "http://files.test:9000/private-msnhung/exams/a.mp3"
		public  = "http://files.test:9000/msnhung/uploads/a.mp3"
		foreign = "https://evil.test/private-msnhung/exams/a.mp3"
	)

	signed, err := h.Sign(ctx, private)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(signed, private+"?") || !strings.Contains(signed, "X-Amz-Expires=21600") {
		t.Fatalf("signed = %s, want a 6 hour link", signed)
	}
	for in, want := range map[string]string{signed: private, private: private, public: public, foreign + "?x=1": foreign + "?x=1"} {
		if got := h.Canonical(in); got != want {
			t.Errorf("Canonical(%s) = %s, want %s", in, got, want)
		}
	}
	if got, err := h.Sign(ctx, public); err != nil || got != public {
		t.Errorf("a public file must stay as it is, got %s %v", got, err)
	}
	for url, want := range map[string]bool{private: true, signed: true, public: false, foreign: false, "": false} {
		if got := h.IsPrivate(url); got != want {
			t.Errorf("IsPrivate(%s) = %v", url, got)
		}
	}
	if got, err := h.MakePrivate(ctx, signed); err != nil || got != private {
		t.Errorf("MakePrivate of a private file = %s %v", got, err)
	}
	for _, bad := range []string{"https://evil.test/a.mp3", foreign, "http://files.test:9000/msnhung/", "http://files.test:9000/msnhung/../private-msnhung/x.mp3"} {
		if _, err := h.MakePrivate(ctx, bad); !errors.Is(err, ErrForeignURL) {
			t.Errorf("MakePrivate(%s) = %v, want ErrForeignURL", bad, err)
		}
	}
	dl, err := h.SignDownload(ctx, private, "Đề 1.mp3")
	if err != nil || !strings.Contains(dl, "response-content-disposition=attachment") {
		t.Errorf("download link = %s %v", dl, err)
	}

	// Without credentials nothing can be signed, so nothing counts as private.
	bare, err := NewHandler(config.S3{Endpoint: "files.test:9000", PrivateBucket: "private-msnhung"})
	if err != nil {
		t.Fatal(err)
	}
	if bare.IsPrivate(private) || bare.IsPrivate("") {
		t.Error("a store without credentials has no private files")
	}
}
