// Package mailer sends plain-text emails.
package mailer

import (
	"crypto/tls"
	"encoding/base64"
	"net"
	"net/smtp"
	"strings"
	"time"

	"msnhung/api/internal/config"
)

const timeout = 10 * time.Second

// Send mails body to one address. It does nothing when no server or no recipient is set.
func Send(cfg config.SMTP, to, subject, body string) error {
	if cfg.Host == "" || to == "" {
		return nil
	}
	msg := "From: " + cfg.From + "\r\nTo: " + to +
		"\r\nSubject: =?UTF-8?B?" + b64(subject) + "?=" +
		"\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" +
		strings.ReplaceAll(strings.ReplaceAll(body, "\r\n", "\n"), "\n", "\r\n")
	return deliver(cfg, to, []byte(msg), &tls.Config{ServerName: cfg.Host})
}

func b64(s string) string { return base64.StdEncoding.EncodeToString([]byte(s)) }

// deliver is smtp.SendMail with a hard deadline on the whole conversation. It uses STARTTLS when the server
// offers it, and logs in when a user is set (never without TLS: smtp.PlainAuth refuses).
func deliver(cfg config.SMTP, to string, msg []byte, tlsConf *tls.Config) error {
	conn, err := net.DialTimeout("tcp", net.JoinHostPort(cfg.Host, cfg.Port), timeout)
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close() }()
	if err := conn.SetDeadline(time.Now().Add(timeout)); err != nil {
		return err
	}
	c, err := smtp.NewClient(conn, cfg.Host)
	if err != nil {
		return err
	}
	defer func() { _ = c.Close() }()
	if ok, _ := c.Extension("STARTTLS"); ok {
		if err := c.StartTLS(tlsConf); err != nil {
			return err
		}
	}
	if cfg.User != "" {
		if err := c.Auth(smtp.PlainAuth("", cfg.User, cfg.Password, cfg.Host)); err != nil {
			return err
		}
	}
	if err := c.Mail(cfg.From); err != nil {
		return err
	}
	if err := c.Rcpt(to); err != nil {
		return err
	}
	wc, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := wc.Write(msg); err != nil {
		return err
	}
	if err := wc.Close(); err != nil {
		return err
	}
	return c.Quit()
}
