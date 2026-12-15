// Package lead stores placement-test registrations and notifies the center by email.
package lead

import (
	"fmt"
	"log/slog"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"msnhung/api/internal/config"
	"msnhung/api/internal/httpx"
	"msnhung/api/internal/store"
)

var phonePattern = regexp.MustCompile(`^\+?[0-9 ]{9,15}$`)

type Input struct {
	Name    string  `json:"name"`
	Phone   string  `json:"phone"`
	Email   *string `json:"email,omitempty"`
	Goal    *string `json:"goal,omitempty"`
	ExamID  *int64  `json:"exam_id,omitempty"`
	Consent bool    `json:"consent"`
}

type Created struct {
	ID        int64     `json:"id"`
	CreatedAt time.Time `json:"created_at"`
}

type Handler struct {
	q       *store.Queries
	smtp    config.SMTP
	sending chan struct{} // caps concurrent notification emails
}

func NewHandler(q *store.Queries, smtp config.SMTP) *Handler {
	return &Handler{q: q, smtp: smtp, sending: make(chan struct{}, 4)}
}

// Create handles POST /v1/leads.
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var in Input
	if !httpx.Decode(w, r, &in) {
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	in.Phone = strings.TrimSpace(in.Phone)
	in.Email = trim(in.Email)
	in.Goal = trim(in.Goal)

	errs := map[string]string{}
	if n := utf8.RuneCountInString(in.Name); n < 2 || n > 100 {
		errs["name"] = "Họ tên cần từ 2 đến 100 ký tự."
	}
	if !phonePattern.MatchString(in.Phone) {
		errs["phone"] = "Số điện thoại không hợp lệ."
	}
	if in.Email != nil {
		if _, err := mail.ParseAddress(*in.Email); err != nil || len(*in.Email) > 254 {
			errs["email"] = "Email không hợp lệ."
		}
	}
	if in.Goal != nil && utf8.RuneCountInString(*in.Goal) > 300 {
		errs["goal"] = "Mục tiêu tối đa 300 ký tự."
	}
	if !in.Consent {
		errs["consent"] = "Bạn cần đồng ý với Chính sách bảo mật."
	}
	if in.ExamID != nil {
		exists, err := h.q.ExamExists(r.Context(), *in.ExamID)
		if err != nil {
			httpx.Internal(w, r, err)
			return
		}
		if !exists {
			errs["exam_id"] = "Bài kiểm tra không tồn tại."
		}
	}
	if len(errs) > 0 {
		httpx.ValidationError(w, errs)
		return
	}

	row, err := h.q.CreateLead(r.Context(), store.CreateLeadParams{
		Name: in.Name, Phone: in.Phone, Email: in.Email, Goal: in.Goal, ExamID: in.ExamID, Consent: in.Consent, Source: "web",
	})
	if err != nil {
		httpx.Internal(w, r, err)
		return
	}
	// Best effort: the lead is already saved. At most cap(h.sending) emails in flight (each has a
	// hard deadline); beyond that the email is skipped and the lead is still in the database.
	select {
	case h.sending <- struct{}{}:
		go func() {
			defer func() { <-h.sending }()
			h.notify(in)
		}()
	default:
		slog.Warn("lead notification skipped: too many emails in flight", "lead_id", row.ID)
	}
	httpx.JSON(w, http.StatusCreated, Created{ID: row.ID, CreatedAt: row.CreatedAt})
}

func (h *Handler) notify(in Input) {
	if h.smtp.Host == "" || h.smtp.LeadNotifyTo == "" {
		return
	}
	body := fmt.Sprintf("Họ tên: %s\r\nSố điện thoại: %s\r\nEmail: %s\r\nMục tiêu: %s\r\n",
		in.Name, in.Phone, deref(in.Email), deref(in.Goal))
	msg := "From: " + h.smtp.From + "\r\nTo: " + h.smtp.LeadNotifyTo +
		"\r\nSubject: =?UTF-8?B?" + b64("Đăng ký kiểm tra trình độ mới") + "?=" +
		"\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" + body
	if err := sendMail(h.smtp.Host, h.smtp.Port, h.smtp.From, h.smtp.LeadNotifyTo, []byte(msg), 10*time.Second); err != nil {
		slog.Warn("lead notification email failed", "err", err)
	}
}

func trim(s *string) *string {
	if s == nil {
		return nil
	}
	t := strings.TrimSpace(*s)
	if t == "" {
		return nil
	}
	return &t
}

func deref(s *string) string {
	if s == nil {
		return "-"
	}
	return *s
}
