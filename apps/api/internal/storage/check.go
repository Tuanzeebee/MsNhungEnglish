package storage

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
)

// Check tries the configured store the way the site uses it and reports each step ("api check-storage").
// Most of what can go wrong is set in the provider's dashboard, where no other test can see it. site is the
// website's origin: browsers upload straight to the store, so its CORS rules must allow it.
func (h *Handler) Check(ctx context.Context, site string, report func(step string, err error)) error {
	failed := 0
	step := func(name string, err error) bool {
		report(name, err)
		if err != nil {
			failed++
		}
		return err == nil
	}
	done := func() error {
		if failed > 0 {
			return fmt.Errorf("storage check: %d step(s) failed", failed)
		}
		return nil
	}

	private, err := newPrivateKey(".mp3")
	if err != nil {
		return err
	}
	key := strings.Replace(private, "exams/", "uploads/check/", 1)
	body := []byte("msnhung storage check")
	remove := func(bucket, key string) {
		_ = h.internal.RemoveObject(context.WithoutCancel(ctx), bucket, key, minio.RemoveObjectOptions{})
	}

	_, err = h.Put(ctx, key, body, "audio/mpeg")
	if !step("server uploads to the public bucket", err) {
		return done() // wrong endpoint or keys: nothing below can work
	}
	defer remove(h.bucket, key)

	res, got, err := fetch(ctx, http.MethodGet, h.PublicURL(key), nil, nil)
	if err == nil && (res.StatusCode != http.StatusOK || !bytes.Equal(got, body)) {
		err = fmt.Errorf("status %d: S3_PUBLIC_URL must be the address of the public bucket", res.StatusCode)
	}
	step("visitors can open public files", err)

	step("the website may upload from a browser (CORS)", h.checkUpload(ctx, key, site, body))

	if h.privateURL == "" || h.privateBucket == h.bucket {
		step("files for sale have their own bucket", errors.New("S3_PRIVATE_BUCKET must be a second bucket"))
		return done()
	}
	link, err := h.MakePrivate(ctx, h.PublicURL(key))
	if !step("server copies a file to the private bucket", err) {
		return done()
	}
	defer remove(h.privateBucket, h.privateKey(link))

	signed, err := h.Sign(ctx, link)
	if err == nil {
		res, got, err = fetch(ctx, http.MethodGet, signed, nil, nil)
		if err == nil && (res.StatusCode != http.StatusOK || !bytes.Equal(got, body)) {
			err = fmt.Errorf("status %d", res.StatusCode)
		}
	}
	step("a signed link opens a private file", err)

	for name, url := range map[string]string{
		"a private file stays closed without a signature": link,
		"a private file is not on the public address":     h.PublicURL(h.privateKey(link)),
	} {
		res, _, err := fetch(ctx, http.MethodGet, url, nil, nil)
		if err == nil && res.StatusCode < 400 {
			err = fmt.Errorf("status %d: ANYONE CAN READ PAID FILES, turn public access off for %s", res.StatusCode, h.privateBucket)
		}
		step(name, err)
	}
	return done()
}

// checkUpload does what a browser does with a presigned URL: ask permission (preflight), then PUT.
func (h *Handler) checkUpload(ctx context.Context, key, site string, body []byte) error {
	u, err := h.client.PresignedPutObject(ctx, h.bucket, key, uploadTTL)
	if err != nil {
		return err
	}
	res, _, err := fetch(ctx, http.MethodOptions, u.String(), http.Header{
		"Origin": {site}, "Access-Control-Request-Method": {"PUT"}, "Access-Control-Request-Headers": {"content-type"},
	}, nil)
	if err != nil {
		return err
	}
	origin, headers := res.Header.Get("Access-Control-Allow-Origin"), strings.ToLower(res.Header.Get("Access-Control-Allow-Headers"))
	if res.StatusCode >= 300 || (origin != "*" && origin != site) || (headers != "*" && !strings.Contains(headers, "content-type")) {
		return fmt.Errorf("preflight status %d: the bucket's CORS policy must allow PUT with Content-Type from %s", res.StatusCode, site)
	}
	res, _, err = fetch(ctx, http.MethodPut, u.String(), http.Header{"Origin": {site}, "Content-Type": {"audio/mpeg"}}, body)
	if err == nil && res.StatusCode != http.StatusOK {
		err = fmt.Errorf("PUT status %d", res.StatusCode)
	}
	return err
}

func fetch(ctx context.Context, method, url string, header http.Header, body []byte) (*http.Response, []byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, url, bytes.NewReader(body))
	if err != nil {
		return nil, nil, err
	}
	if header != nil {
		req.Header = header
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = res.Body.Close() }()
	got, err := io.ReadAll(io.LimitReader(res.Body, 1<<16))
	return res, got, err
}
