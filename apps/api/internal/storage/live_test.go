package storage

import (
	"context"
	"net/http"
	"os"
	"testing"

	"msnhung/api/internal/config"
)

// Against the dev S3 (make dev). Skips unless S3_TEST_ENDPOINT is set, e.g. localhost:9000.
func TestPrivateBucketIsClosed(t *testing.T) {
	endpoint := os.Getenv("S3_TEST_ENDPOINT")
	if endpoint == "" {
		t.Skip("S3_TEST_ENDPOINT not set")
	}
	ctx := context.Background()
	h, err := NewHandler(config.S3{
		Endpoint: endpoint, AccessKey: os.Getenv("S3_ACCESS_KEY"), SecretKey: os.Getenv("S3_SECRET_KEY"),
		Bucket: "msnhung", PrivateBucket: "private-msnhung", PublicURL: "http://" + endpoint + "/msnhung",
	})
	if err != nil {
		t.Fatal(err)
	}
	public, err := h.Put(ctx, "uploads/test/private-check.pdf", []byte("%PDF-test"), "application/pdf")
	if err != nil {
		t.Fatal(err)
	}
	private, err := h.MakePrivate(ctx, public)
	if err != nil {
		t.Fatal(err)
	}
	signed, err := h.Sign(ctx, private)
	if err != nil {
		t.Fatal(err)
	}
	for url, want := range map[string]int{public: 200, private: 403, signed: 200, "http://" + endpoint + "/private-msnhung": 403} {
		res, err := http.Get(url) //nolint:gosec // our own dev store
		if err != nil {
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != want {
			t.Errorf("GET %.90s = %d, want %d", url, res.StatusCode, want)
		}
	}
	if data, err := h.ReadPrivate(ctx, private, 100); err != nil || string(data) != "%PDF-test" {
		t.Errorf("read = %q %v", data, err)
	}
	if _, err := h.ReadPrivate(ctx, private, 3); err != ErrTooLarge {
		t.Errorf("over the limit = %v, want ErrTooLarge", err)
	}
	if _, err := h.MakePrivate(ctx, h.PublicURL("uploads/test/missing.mp3")); err != ErrForeignURL {
		t.Errorf("missing file = %v, want ErrForeignURL", err)
	}
}

// Same store as above. The second case is the mistake that matters: files for sale in the public bucket's reach.
func TestCheck(t *testing.T) {
	endpoint := os.Getenv("S3_TEST_ENDPOINT")
	if endpoint == "" {
		t.Skip("S3_TEST_ENDPOINT not set")
	}
	check := func(private, publicURL string) error {
		h, err := NewHandler(config.S3{
			Endpoint: endpoint, AccessKey: os.Getenv("S3_ACCESS_KEY"), SecretKey: os.Getenv("S3_SECRET_KEY"),
			Bucket: "msnhung", PrivateBucket: private, PublicURL: publicURL,
		})
		if err != nil {
			t.Fatal(err)
		}
		return h.Check(context.Background(), "http://localhost:3000", func(step string, err error) { t.Log(step, err) })
	}
	good := "http://" + endpoint + "/msnhung"
	if err := check("private-msnhung", good); err != nil {
		t.Error(err)
	}
	if check("msnhung", good) == nil {
		t.Error("one bucket for both kinds of files must fail")
	}
	if check("private-msnhung", "http://"+endpoint+"/wrong") == nil {
		t.Error("a wrong public address must fail")
	}
}
