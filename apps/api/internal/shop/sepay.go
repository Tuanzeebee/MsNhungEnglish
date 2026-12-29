package shop

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"msnhung/api/internal/httpx"
)

const (
	maxWebhookBytes = 64 << 10
	// SePay retries for about 33 minutes and does not document whether a retry is signed anew.
	// Replays inside this window are harmless: a transaction id is processed once.
	maxWebhookAge = time.Hour
)

var orderCode = regexp.MustCompile(`MN[A-HJ-NP-Z2-9]{8}`)

// Transaction is what we use of SePay's payload. Other fields are ignored: they may add some.
type Transaction struct {
	ID              int64   `json:"id"`
	AccountNumber   string  `json:"accountNumber"`
	SubAccount      string  `json:"subAccount"`
	Code            string  `json:"code"`
	Content         string  `json:"content"`
	TransferType    string  `json:"transferType"`
	TransferAmount  float64 `json:"transferAmount"` // a whole number of đồng, maybe written 50000.00
	ReferenceCode   string  `json:"referenceCode"`
	TransactionDate string  `json:"transactionDate"`
}

func (t Transaction) valid() bool {
	return t.ID > 0 && t.TransferAmount > 0 && t.TransferAmount < 1e15 && t.TransferAmount == math.Trunc(t.TransferAmount)
}

// VerifySignature checks SePay's HMAC over the exact bytes received. An empty secret accepts nothing.
func VerifySignature(secret string, body []byte, signature, timestamp string, now time.Time) bool {
	sent, err := strconv.ParseInt(timestamp, 10, 64)
	if secret == "" || err != nil || now.Sub(time.Unix(sent, 0)).Abs() > maxWebhookAge {
		return false
	}
	sum, found := strings.CutPrefix(signature, "sha256=")
	got, err := hex.DecodeString(sum)
	if !found || err != nil {
		return false
	}
	m := hmac.New(sha256.New, []byte(secret))
	m.Write([]byte(timestamp + "."))
	m.Write(body)
	return hmac.Equal(got, m.Sum(nil))
}

// OrderCodes finds the order codes in a transfer. Banks change the case and add text around them.
func OrderCodes(code, content string) []string {
	found := orderCode.FindAllString(strings.ToUpper(code+" "+content), -1)
	if len(found) == 0 {
		return nil
	}
	return unique(found)
}

// SePay handles POST /v1/webhooks/sepay. SePay sends again after a 5xx, so only a failure on our side
// answers one; a transfer we cannot match is stored for the teacher and acknowledged.
func (h *Handler) SePay(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxWebhookBytes))
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			httpx.Error(w, http.StatusRequestEntityTooLarge, "bad_request", "Dữ liệu gửi lên quá lớn.")
			return
		}
		httpx.Error(w, http.StatusBadRequest, "bad_request", "Không đọc được dữ liệu.")
		return
	}
	if !VerifySignature(h.svc.pay.Secret, body, r.Header.Get("X-SePay-Signature"), r.Header.Get("X-SePay-Timestamp"), time.Now()) {
		slog.WarnContext(r.Context(), "sepay webhook rejected: bad signature")
		httpx.Error(w, http.StatusUnauthorized, "unauthenticated", "Chữ ký không hợp lệ.")
		return
	}
	var t Transaction
	if err := json.Unmarshal(body, &t); err != nil || !t.valid() {
		slog.ErrorContext(r.Context(), "sepay webhook rejected: unexpected payload", "err", err, "sepay_id", t.ID)
		httpx.Error(w, http.StatusBadRequest, "bad_request", "Dữ liệu giao dịch không hợp lệ.")
		return
	}
	if err := h.svc.Receive(r.Context(), t); err != nil {
		httpx.Internal(w, r, err)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"success": true})
}
