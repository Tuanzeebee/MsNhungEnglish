// Package httpx holds HTTP helpers shared by all handlers: JSON encoding, the error envelope,
// request decoding and middleware.
package httpx

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

const maxBodyBytes = 1 << 20 // 1 MiB is plenty for an exam with ~200 questions.

type errorBody struct {
	Error errorDetail `json:"error"`
}

type errorDetail struct {
	Code    string            `json:"code"`
	Message string            `json:"message"`
	Details map[string]string `json:"details,omitempty"`
}

// JSON writes v as a JSON response.
func JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if v != nil {
		_ = json.NewEncoder(w).Encode(v)
	}
}

// Error writes the standard error envelope. message is shown to end users (Vietnamese).
func Error(w http.ResponseWriter, status int, code, message string) {
	JSON(w, status, errorBody{Error: errorDetail{Code: code, Message: message}})
}

// ValidationError writes a 422 with a field → message map.
func ValidationError(w http.ResponseWriter, details map[string]string) {
	JSON(w, http.StatusUnprocessableEntity, errorBody{Error: errorDetail{
		Code: "validation_failed", Message: "Dữ liệu chưa hợp lệ.", Details: details,
	}})
}

// Internal logs err and writes a generic 500 without leaking details.
func Internal(w http.ResponseWriter, r *http.Request, err error) {
	slog.ErrorContext(r.Context(), "internal error", "err", err, "request_id", middleware.GetReqID(r.Context()), "path", r.URL.Path)
	Error(w, http.StatusInternalServerError, "internal", "Có lỗi xảy ra, vui lòng thử lại sau.")
}

// Decode reads a JSON body into dst. On failure it writes a 400 and returns false.
func Decode(w http.ResponseWriter, r *http.Request, dst any) bool {
	return DecodeLimit(w, r, dst, maxBodyBytes)
}

// DecodeLimit is Decode with its own size cap, for the few routes that take more than 1 MiB.
func DecodeLimit(w http.ResponseWriter, r *http.Request, dst any, maxBytes int64) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		msg := "Dữ liệu gửi lên không đúng định dạng JSON."
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			msg = "Dữ liệu gửi lên quá lớn."
		}
		Error(w, http.StatusBadRequest, "bad_request", msg)
		return false
	}
	if dec.Decode(&struct{}{}) != io.EOF {
		Error(w, http.StatusBadRequest, "bad_request", "Dữ liệu gửi lên không đúng định dạng JSON.")
		return false
	}
	return true
}

// IDParam parses a positive int64 path parameter. On failure it writes a 404 and returns false.
func IDParam(w http.ResponseWriter, r *http.Request, name string) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, name), 10, 64)
	if err != nil || id <= 0 {
		Error(w, http.StatusNotFound, "not_found", "Không tìm thấy.")
		return 0, false
	}
	return id, true
}

// Logger logs one structured line per request.
func Logger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(ww, r)
		slog.InfoContext(r.Context(), "request",
			"method", r.Method,
			"path", r.URL.Path,
			"status", ww.Status(),
			"bytes", ww.BytesWritten(),
			"duration_ms", time.Since(start).Milliseconds(),
			"request_id", middleware.GetReqID(r.Context()),
		)
	})
}

// RequestIDHeader echoes the request id back so clients can quote it in bug reports.
func RequestIDHeader(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Request-ID", middleware.GetReqID(r.Context()))
		next.ServeHTTP(w, r)
	})
}
