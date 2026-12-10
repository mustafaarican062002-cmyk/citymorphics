package main

// Account mails through Resend, adapted from bones-cloud internal/mail.

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"time"
)

type message struct{ To, Subject, Text string }

type sender interface {
	send(ctx context.Context, m message, kind string) error
}

type resend struct{ key, from string }

func (r resend) send(ctx context.Context, m message, kind string) error {
	body, _ := json.Marshal(map[string]any{"from": r.from, "to": []string{m.To}, "subject": m.Subject, "text": m.Text})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+r.key)
	req.Header.Set("Content-Type", "application/json")
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return fmt.Errorf("mail %s: %w", kind, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return fmt.Errorf("mail %s: resend %d: %s", kind, resp.StatusCode, b)
	}
	return nil
}

var errNotSent = errors.New("mail: not sent, no RESEND key")

// logMail stands in when no Resend key is set. It never logs the body: bodies carry one-time links.
type logMail struct{}

func (logMail) send(_ context.Context, m message, kind string) error {
	slog.Info("mail: not sent, no RESEND key", "kind", kind, "to", m.To)
	return errNotSent
}

func verifyMail(link string) message {
	return message{Subject: "CityMorphics: verify your email address", Text: "Hello,\n\nOpen this link to verify your CityMorphics account (valid for 48 hours):\n\n" + link + "\n\nIf you did not create this account, you can ignore this email.\n"}
}

func resetMail(link string) message {
	return message{Subject: "CityMorphics: reset your password", Text: "Hello,\n\nOpen this link to reset your password (valid for 1 hour):\n\n" + link + "\n\nIf you did not request this, you can ignore this email.\n"}
}
