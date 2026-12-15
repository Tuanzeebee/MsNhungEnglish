// Package storage issues presigned upload URLs for exam audio and images (any S3-compatible store: SeaweedFS in dev, S3/R2 in production).
package storage

import (
	"crypto/rand"
	"encoding/hex"
	"net/http"
	"path"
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
}

type Handler struct {
	client    *minio.Client
	bucket    string
	publicURL string
}

// NewHandler builds the client without contacting the server (region is fixed, so presigning
// never needs a network round trip). The bucket itself is created by the dev s3 container (infra/docker/s3/entrypoint.sh).
func NewHandler(cfg config.S3) (*Handler, error) {
	c, err := minio.New(cfg.Endpoint, &minio.Options{
		Creds:  credentials.NewStaticV4(cfg.AccessKey, cfg.SecretKey, ""),
		Secure: cfg.UseSSL,
		Region: "us-east-1",
	})
	if err != nil {
		return nil, err
	}
	return &Handler{client: c, bucket: cfg.Bucket, publicURL: strings.TrimSuffix(cfg.PublicURL, "/")}, nil
}

type presignRequest struct {
	ContentType string `json:"content_type"`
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
		httpx.ValidationError(w, map[string]string{"content_type": "Chỉ nhận audio (mp3, m4a, wav) hoặc ảnh (jpg, png, webp)."})
		return
	}
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		httpx.Internal(w, r, err)
		return
	}
	key := path.Join("uploads", time.Now().Format("2006/01"), hex.EncodeToString(b)+ext)
	u, err := h.client.PresignedPutObject(r.Context(), h.bucket, key, uploadTTL)
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, presignResponse{
		UploadURL: u.String(), PublicURL: h.publicURL + "/" + key, Key: key, ExpiresAt: time.Now().Add(uploadTTL),
	})
}
