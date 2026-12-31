// Package storage issues presigned upload URLs for exam audio and images (any S3-compatible store: SeaweedFS in dev, S3/R2 in production).
package storage

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"net/http"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"

	"msnhung/api/internal/config"
	"msnhung/api/internal/httpx"
)

const uploadTTL = 15 * time.Minute

var allowedTypes = map[string]string{
	"audio/mpeg": ".mp3",
	"audio/mp4":  ".m4a",
	"audio/wav":  ".wav",
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/webp": ".webp",
	// ETS book import (/quan-tri/nhap-de): scanned PDFs and zipped folders.
	"application/pdf": ".pdf",
	"application/zip": ".zip",
	// Vocabulary lists the AI reads (/quan-tri/tu-vung).
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
}

type Handler struct {
	client    *minio.Client // signs browser URLs (Endpoint)
	internal  *minio.Client // server-side Get/Put (InternalEndpoint)
	bucket    string
	publicURL string

	privateBucket string
	privateURL    string // in front of every private key; "" without credentials
}

// NewHandler builds the client without contacting the server (region is fixed, so presigning
// never needs a network round trip). The bucket itself is created by the dev s3 container (infra/docker/s3/entrypoint.sh).
func NewHandler(cfg config.S3) (*Handler, error) {
	newClient := func(endpoint string) (*minio.Client, error) {
		return minio.New(endpoint, &minio.Options{
			Creds:  credentials.NewStaticV4(cfg.AccessKey, cfg.SecretKey, ""),
			Secure: cfg.UseSSL,
			Region: "us-east-1",
		})
	}
	c, err := newClient(cfg.Endpoint)
	if err != nil {
		return nil, err
	}
	internal := c
	if cfg.InternalEndpoint != "" && cfg.InternalEndpoint != cfg.Endpoint {
		if internal, err = newClient(cfg.InternalEndpoint); err != nil {
			return nil, err
		}
	}
	h := &Handler{client: c, internal: internal, bucket: cfg.Bucket, publicURL: strings.TrimSuffix(cfg.PublicURL, "/"), privateBucket: cfg.PrivateBucket}
	if h.privateURL, err = h.privateBase(cfg.AccessKey); err != nil {
		return nil, err
	}
	return h, nil
}

// Get reads a whole object (page images for re-cropping, a few MB at most).
func (h *Handler) Get(ctx context.Context, key string) ([]byte, error) {
	obj, err := h.internal.GetObject(ctx, h.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, err
	}
	defer func() { _ = obj.Close() }()
	var buf bytes.Buffer
	if _, err := buf.ReadFrom(obj); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// PublicURL is the URL the browser loads key from.
func (h *Handler) PublicURL(key string) string { return h.publicURL + "/" + key }

// Put stores data under key and returns its public URL.
func (h *Handler) Put(ctx context.Context, key string, data []byte, contentType string) (string, error) {
	_, err := h.internal.PutObject(ctx, h.bucket, key, bytes.NewReader(data), int64(len(data)), minio.PutObjectOptions{ContentType: contentType})
	if err != nil {
		return "", err
	}
	return h.PublicURL(key), nil
}

// uploadedImage matches the keys Presign gives to pictures.
var uploadedImage = regexp.MustCompile(`^uploads/\d{4}/\d{2}/[0-9a-f]{24}\.(jpg|png|webp)$`)

func (h *Handler) imageKey(url string) (string, bool) {
	key, ok := strings.CutPrefix(url, h.publicURL+"/")
	return key, ok && uploadedImage.MatchString(key)
}

// IsUploadedImage reports whether url is a picture uploaded through Presign.
func (h *Handler) IsUploadedImage(url string) bool {
	_, ok := h.imageKey(url)
	return ok
}

// RemoveUpload deletes an uploaded picture by its public URL.
func (h *Handler) RemoveUpload(ctx context.Context, url string) error {
	key, ok := h.imageKey(url)
	if !ok {
		return fmt.Errorf("not an uploaded picture: %s", url)
	}
	return h.internal.RemoveObject(ctx, h.bucket, key, minio.RemoveObjectOptions{})
}

type presignRequest struct {
	ContentType string `json:"content_type"`
	Private     bool   `json:"private"` // a file of an exam for sale
}

type presignResponse struct {
	UploadURL string    `json:"upload_url"`
	PublicURL string    `json:"public_url"`
	Key       string    `json:"key"`
	ExpiresAt time.Time `json:"expires_at"`
}

// Presign handles POST /v1/uploads/presign (staff): the client PUTs the file to upload_url.
func (h *Handler) Presign(w http.ResponseWriter, r *http.Request) {
	var req presignRequest
	if !httpx.Decode(w, r, &req) {
		return
	}
	ext, ok := allowedTypes[req.ContentType]
	if !ok {
		httpx.ValidationError(w, map[string]string{"content_type": "Chỉ nhận audio (mp3, m4a, wav), ảnh (jpg, png, webp), PDF, Word (.docx) hoặc file .zip."})
		return
	}
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		httpx.Internal(w, r, err)
		return
	}
	bucket, base := h.bucket, h.publicURL+"/"
	key := path.Join("uploads", time.Now().Format("2006/01"), hex.EncodeToString(b)+ext)
	if req.Private {
		bucket, base = h.privateBucket, h.privateURL
		key = "exams/" + hex.EncodeToString(b) + ext
	}
	u, err := h.client.PresignedPutObject(r.Context(), bucket, key, uploadTTL)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, presignResponse{
		UploadURL: u.String(), PublicURL: base + key, Key: key, ExpiresAt: time.Now().Add(uploadTTL),
	})
}
