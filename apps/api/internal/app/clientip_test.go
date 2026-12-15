package app

import (
	"net/http/httptest"
	"testing"
)

func TestClientIP(t *testing.T) {
	cases := []struct {
		name string
		xff  []string
		want string
	}{
		{"direct (mobile)", nil, "10.0.0.9"},
		{"proxy appended", []string{"1.2.3.4, 203.0.113.7"}, "203.0.113.7"},
		{"forged entries ignored", []string{"6.6.6.6", "1.1.1.1, 203.0.113.7"}, "203.0.113.7"},
	}
	for _, c := range cases {
		r := httptest.NewRequest("POST", "/v1/auth/login", nil)
		r.RemoteAddr = "10.0.0.9:5555"
		r.Header.Set("X-Real-IP", "6.6.6.6")
		for _, v := range c.xff {
			r.Header.Add("X-Forwarded-For", v)
		}
		if got, _ := clientIP(r); got != c.want {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}
