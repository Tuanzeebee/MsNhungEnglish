package mailer

import (
	"bufio"
	"crypto/tls"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"msnhung/api/internal/config"
)

// fakeSMTP serves one conversation and returns every line the client sent. cert nil = no STARTTLS.
func fakeSMTP(t *testing.T, cert *tls.Certificate) (port string, lines <-chan []string) {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = l.Close() })
	out := make(chan []string, 1)
	go func() {
		conn, err := l.Accept()
		if err != nil {
			return
		}
		defer func() { _ = conn.Close() }()
		var got []string
		defer func() { out <- got }()
		say := func(s string) { _, _ = conn.Write([]byte(s + "\r\n")) }
		r := bufio.NewReader(conn)
		secure, inData := false, false
		say("220 fake")
		for {
			line, err := r.ReadString('\n')
			if err != nil {
				return
			}
			line = strings.TrimRight(line, "\r\n")
			got = append(got, line)
			switch {
			case inData:
				if line == "." {
					inData = false
					say("250 ok")
				}
			case strings.HasPrefix(line, "EHLO"):
				if cert != nil && !secure {
					say("250-fake\r\n250 STARTTLS")
				} else {
					say("250-fake\r\n250 AUTH PLAIN")
				}
			case line == "STARTTLS":
				say("220 go")
				conn = tls.Server(conn, &tls.Config{Certificates: []tls.Certificate{*cert}})
				r, secure = bufio.NewReader(conn), true
			case strings.HasPrefix(line, "AUTH"):
				say("235 ok")
			case line == "DATA":
				inData = true
				say("354 go")
			case line == "QUIT":
				say("221 bye")
				return
			default:
				say("250 ok")
			}
		}
	}()
	_, port, _ = net.SplitHostPort(l.Addr().String())
	return port, out
}

func TestDeliverLogsInOverTLS(t *testing.T) {
	// httptest carries a ready-made certificate for 127.0.0.1.
	ts := httptest.NewTLSServer(nil)
	defer ts.Close()
	roots := ts.Client().Transport.(*http.Transport).TLSClientConfig.RootCAs
	port, lines := fakeSMTP(t, &ts.TLS.Certificates[0])

	cfg := config.SMTP{Host: "127.0.0.1", Port: port, From: "a@x.test", User: "u", Password: "p"}
	if err := deliver(cfg, "b@x.test", []byte("hello\r\n"), &tls.Config{ServerName: cfg.Host, RootCAs: roots}); err != nil {
		t.Fatal(err)
	}
	got := strings.Join(<-lines, "\n")
	tlsAt, authAt := strings.Index(got, "STARTTLS"), strings.Index(got, "AUTH PLAIN")
	if tlsAt < 0 || authAt < tlsAt || !strings.Contains(got, "hello") {
		t.Fatalf("want STARTTLS, then AUTH, then the message; got:\n%s", got)
	}
}

func TestDeliverWithoutLogin(t *testing.T) {
	port, lines := fakeSMTP(t, nil)
	if err := Send(config.SMTP{Host: "127.0.0.1", Port: port, From: "a@x.test"}, "b@x.test", "Chào", "nội dung"); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(<-lines, "\n"); strings.Contains(got, "AUTH") || !strings.Contains(got, "nội dung") {
		t.Fatalf("got:\n%s", got)
	}
}

func TestUntrustedCertificateStopsLogin(t *testing.T) {
	ts := httptest.NewTLSServer(nil)
	defer ts.Close()
	port, lines := fakeSMTP(t, &ts.TLS.Certificates[0])
	cfg := config.SMTP{Host: "127.0.0.1", Port: port, From: "a@x.test", User: "u", Password: "p"}
	if err := Send(cfg, "b@x.test", "s", "b"); err == nil {
		t.Fatal("an untrusted certificate must be refused")
	}
	if got := strings.Join(<-lines, "\n"); strings.Contains(got, "AUTH") {
		t.Fatalf("credentials were sent:\n%s", got)
	}
}
