package storage

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"io"
	"mime"
	"net/url"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
)

// Files of exams for sale live in a second bucket that nobody can read without a signed link. The
// database keeps the plain URL (the "canonical" one); links are signed each time an exam is read.

// signedTTL covers the longest exam (300 minutes) with time to spare.
const signedTTL = 6 * time.Hour

var (
	// ErrForeignURL: the file is not in our storage, so it cannot be protected.
	ErrForeignURL = errors.New("file is not in our storage")
	ErrTooLarge   = errors.New("file is too large")

	safeKey = regexp.MustCompile(`^[\w-]+(\.[\w-]+)*(/[\w-]+(\.[\w-]+)*)*$`)
)

// privateBase finds the URL in front of every private key by signing one, so it is right for both
// bucket-in-path (SeaweedFS, R2) and bucket-in-host (AWS) stores. Without credentials there is none.
func (h *Handler) privateBase(accessKey string) (string, error) {
	if accessKey == "" || h.privateBucket == "" {
		return "", nil
	}
	const probe = "x"
	u, err := h.client.PresignedGetObject(context.Background(), h.privateBucket, probe, signedTTL, nil)
	if err != nil {
		return "", err
	}
	u.RawQuery = ""
	return strings.TrimSuffix(u.String(), probe), nil
}

// IsPrivate reports whether url (signed or not) is a file in the private bucket.
func (h *Handler) IsPrivate(url string) bool {
	return h.privateURL != "" && strings.HasPrefix(url, h.privateURL)
}

// Canonical drops the signature of a private link; every other URL is returned unchanged.
func (h *Handler) Canonical(url string) string {
	if !h.IsPrivate(url) {
		return url
	}
	plain, _, _ := strings.Cut(url, "?")
	return plain
}

// Sign returns a link to a private file that works for signedTTL; every other URL is returned unchanged.
func (h *Handler) Sign(ctx context.Context, url string) (string, error) {
	return h.sign(ctx, url, nil)
}

// SignDownload is Sign for a link the browser saves as filename instead of opening.
func (h *Handler) SignDownload(ctx context.Context, link, filename string) (string, error) {
	return h.sign(ctx, link, url.Values{
		"response-content-disposition": {mime.FormatMediaType("attachment", map[string]string{"filename": filename})},
	})
}

func (h *Handler) sign(ctx context.Context, link string, params url.Values) (string, error) {
	if !h.IsPrivate(link) {
		return link, nil
	}
	u, err := h.client.PresignedGetObject(ctx, h.privateBucket, h.privateKey(link), signedTTL, params)
	if err != nil {
		return "", err
	}
	return u.String(), nil
}

func (h *Handler) privateKey(url string) string {
	return strings.TrimPrefix(h.Canonical(url), h.privateURL)
}

// MakePrivate returns the canonical private URL of a file, copying it over from the public bucket
// first when needed. The public original stays: import drafts and other exams may still use it.
func (h *Handler) MakePrivate(ctx context.Context, url string) (string, error) {
	if h.IsPrivate(url) {
		return h.Canonical(url), nil
	}
	key, ok := strings.CutPrefix(url, h.publicURL+"/")
	if !ok || h.publicURL == "" || h.privateURL == "" || !safeKey.MatchString(key) {
		return "", ErrForeignURL
	}
	dst, err := newPrivateKey(path.Ext(key))
	if err != nil {
		return "", err
	}
	_, err = h.internal.CopyObject(ctx,
		minio.CopyDestOptions{Bucket: h.privateBucket, Object: dst},
		minio.CopySrcOptions{Bucket: h.bucket, Object: key})
	if err != nil {
		if code := minio.ToErrorResponse(err).Code; code == minio.NoSuchKey {
			return "", ErrForeignURL
		}
		return "", err
	}
	return h.privateURL + dst, nil
}

// ReadPrivate loads a private file into memory, up to maxBytes.
func (h *Handler) ReadPrivate(ctx context.Context, url string, maxBytes int64) ([]byte, error) {
	if !h.IsPrivate(url) {
		return nil, ErrForeignURL
	}
	obj, err := h.internal.GetObject(ctx, h.privateBucket, h.privateKey(url), minio.GetObjectOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = obj.Close() }()
	data, err := io.ReadAll(io.LimitReader(obj, maxBytes+1))
	if err != nil {
		if minio.ToErrorResponse(err).Code == minio.NoSuchKey {
			return nil, ErrForeignURL
		}
		return nil, err
	}
	if int64(len(data)) > maxBytes {
		return nil, ErrTooLarge
	}
	return data, nil
}

func newPrivateKey(ext string) (string, error) {
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return "exams/" + hex.EncodeToString(b) + ext, nil
}
