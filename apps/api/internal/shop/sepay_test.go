package shop

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"slices"
	"strconv"
	"testing"
	"time"
)

func signed(secret, ts string, body []byte) string {
	m := hmac.New(sha256.New, []byte(secret))
	m.Write([]byte(ts + "."))
	m.Write(body)
	return "sha256=" + hex.EncodeToString(m.Sum(nil))
}

func TestVerifySignature(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	at := func(d time.Duration) string { return strconv.FormatInt(now.Add(d).Unix(), 10) }
	body := []byte(`{"id":1}`)
	good := signed("secret", at(0), body)
	for name, tc := range map[string]struct {
		secret, sig, ts string
		body            []byte
		want            bool
	}{
		"good":               {"secret", good, at(0), body, true},
		"retried 40 minutes": {"secret", signed("secret", at(-40*time.Minute), body), at(-40 * time.Minute), body, true},
		"too old":            {"secret", signed("secret", at(-61*time.Minute), body), at(-61 * time.Minute), body, false},
		"from the future":    {"secret", signed("secret", at(61*time.Minute), body), at(61 * time.Minute), body, false},
		"other body":         {"secret", good, at(0), []byte(`{"id":2}`), false},
		"other secret":       {"other", good, at(0), body, false},
		"other timestamp":    {"secret", good, at(time.Second), body, false},
		"no secret set":      {"", signed("", at(0), body), at(0), body, false},
		"no signature":       {"secret", "", at(0), body, false},
		"no prefix":          {"secret", good[len("sha256="):], at(0), body, false},
		"no timestamp":       {"secret", signed("secret", "", body), "", body, false},
		"bad timestamp":      {"secret", signed("secret", "abc", body), "abc", body, false},
	} {
		if got := VerifySignature(tc.secret, tc.body, tc.sig, tc.ts, now); got != tc.want {
			t.Errorf("%s: got %v", name, got)
		}
	}
}

func TestOrderCodes(t *testing.T) {
	for _, tc := range []struct {
		code, content string
		want          []string
	}{
		{"MNABCD2345", "MNABCD2345 chuyen tien", []string{"MNABCD2345"}},
		{"", "MBVCB.123.mnabcd2345.CT tu 0123 toi 456", []string{"MNABCD2345"}},
		{"", "MNABCD2345-MNWXYZ6789", []string{"MNABCD2345", "MNWXYZ6789"}},
		{"DH123456", "MNABCD2345", []string{"MNABCD2345"}},
		{"", "chuyen tien hoc phi", nil},
		{"", "", nil},
	} {
		if got := OrderCodes(tc.code, tc.content); !slices.Equal(got, tc.want) {
			t.Errorf("OrderCodes(%q, %q) = %v, want %v", tc.code, tc.content, got, tc.want)
		}
	}
}
