package main

// Password hashing, tokens and the per-IP limiter, adapted from bones-cloud internal/auth.

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/argon2"
)

const (
	argonT, argonM, argonP = 2, 65536, 1
	saltLen, keyLen        = 16, 32
)

func hashPassword(pw string) (string, error) {
	salt := make([]byte, saltLen)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key := argon2.IDKey([]byte(pw), salt, argonT, argonM, argonP, keyLen)
	b := base64.RawStdEncoding
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s", argon2.Version, argonM, argonT, argonP, b.EncodeToString(salt), b.EncodeToString(key)), nil
}

// verifyPassword uses the parameters stored in the hash; malformed input is false.
func verifyPassword(encoded, pw string) bool {
	f := strings.Split(encoded, "$")
	if len(f) != 6 || f[1] != "argon2id" {
		return false
	}
	var v int
	var m, t uint32
	var p uint8
	if _, err := fmt.Sscanf(f[2], "v=%d", &v); err != nil || v != argon2.Version {
		return false
	}
	if _, err := fmt.Sscanf(f[3], "m=%d,t=%d,p=%d", &m, &t, &p); err != nil || m > 1<<20 || t > 10 || p == 0 {
		return false
	}
	salt, err1 := base64.RawStdEncoding.DecodeString(f[4])
	want, err2 := base64.RawStdEncoding.DecodeString(f[5])
	if err1 != nil || err2 != nil || len(want) == 0 {
		return false
	}
	got := argon2.IDKey([]byte(pw), salt, t, m, p, uint32(len(want)))
	return subtle.ConstantTimeCompare(got, want) == 1
}

// randomString returns n random bytes, base64url encoded.
func randomString(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err) // crypto/rand failure is unrecoverable
	}
	return base64.RawURLEncoding.EncodeToString(b)
}

// newToken returns a random plain token and its SHA-256 (only the hash is stored).
func newToken() (string, []byte) {
	plain := randomString(32)
	return plain, hashToken(plain)
}

func hashToken(plain string) []byte { h := sha256.Sum256([]byte(plain)); return h[:] }

const (
	limitMax    = 10
	limitWindow = 10 * time.Minute
)

// limiter allows 10 attempts per IP per 10 minutes (sliding window, in memory).
type limiter struct {
	mu  sync.Mutex
	hit map[string][]time.Time
}

func newLimiter() *limiter { return &limiter{hit: map[string][]time.Time{}} }

func (l *limiter) allow(ip string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	for k, ts := range l.hit { // prune so the map cannot grow unbounded
		for len(ts) > 0 && now.Sub(ts[0]) > limitWindow {
			ts = ts[1:]
		}
		if len(ts) == 0 {
			delete(l.hit, k)
		} else {
			l.hit[k] = ts
		}
	}
	if len(l.hit[ip]) >= limitMax {
		return false
	}
	l.hit[ip] = append(l.hit[ip], now)
	return true
}
