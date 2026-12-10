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
	return message{Subject: "CityMorphics: e-posta adresinizi doğrulayın", Text: "Merhaba,\n\nCityMorphics hesabınızı doğrulamak için bu bağlantıyı açın (48 saat geçerli):\n\n" + link + "\n\nBu hesabı siz açmadıysanız bu e-postayı yok sayabilirsiniz.\n"}
}

func resetMail(link string) message {
	return message{Subject: "CityMorphics: şifre sıfırlama", Text: "Merhaba,\n\nŞifrenizi sıfırlamak için bu bağlantıyı açın (1 saat geçerli):\n\n" + link + "\n\nBu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.\n"}
}
