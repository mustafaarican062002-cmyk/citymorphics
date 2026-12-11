package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const (
	sessionCookie   = "city_session"
	csrfCookie      = "city_csrf"
	sessionTTL      = 30 * 24 * time.Hour
	maxAuthBody     = 64 << 10
	maxProjectBody  = 50 << 20
	maxUserProjects = 50
	maxUserBytes    = 500 << 20
	maxErrorBody    = 8 << 10
)

type config struct {
	Addr, DataDir, PublicURL, ResendKey, MailFrom string
	StorageCap                                    int64
	CookieSecure                                  bool
}

type server struct {
	st      *store
	cfg     config
	mail    sender
	authLim *limiter // signup + login
	mailLim *limiter // verify, resend, reset
	errLim  *limiter // client error reports
	writeMu sync.Mutex
	dummy   string
}

func newServer(st *store, cfg config, m sender) *server {
	// Fixed hash so unknown emails cost the same argon2 work as known ones.
	dummy, err := hashPassword("dummy-password-for-timing")
	if err != nil {
		panic(err)
	}
	return &server{st: st, cfg: cfg, mail: m, authLim: newLimiter(), mailLim: newLimiter(), errLim: newLimiter(), dummy: dummy}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", s.healthz)
	mux.HandleFunc("POST /api/v1/auth/signup", s.limited(s.authLim, s.signup))
	mux.HandleFunc("POST /api/v1/auth/login", s.limited(s.authLim, s.login))
	mux.HandleFunc("POST /api/v1/auth/logout", s.withAnySession(s.logout))
	mux.HandleFunc("POST /api/v1/auth/verify", s.limited(s.mailLim, s.verify))
	mux.HandleFunc("POST /api/v1/auth/verify/resend", s.limited(s.mailLim, s.withAnySession(s.resend)))
	mux.HandleFunc("POST /api/v1/auth/reset/request", s.limited(s.mailLim, s.resetRequest))
	mux.HandleFunc("POST /api/v1/auth/reset", s.limited(s.mailLim, s.reset))
	mux.HandleFunc("GET /api/v1/me", s.withAnySession(s.me))
	mux.HandleFunc("DELETE /api/v1/me", s.limited(s.authLim, s.withAnySession(s.deleteMe)))
	mux.HandleFunc("GET /api/v1/projects", s.withSession(s.listProjects))
	mux.HandleFunc("POST /api/v1/projects", s.withSession(s.createProject))
	mux.HandleFunc("GET /api/v1/projects/{id}", s.withSession(s.getProject))
	mux.HandleFunc("PUT /api/v1/projects/{id}", s.withSession(s.updateProject))
	mux.HandleFunc("DELETE /api/v1/projects/{id}", s.withSession(s.deleteProject))
	mux.HandleFunc("POST /api/v1/projects/{id}/share", s.withSession(s.share))
	mux.HandleFunc("DELETE /api/v1/projects/{id}/share", s.withSession(s.unshare))
	mux.HandleFunc("GET /api/v1/shared/{token}", s.shared)
	mux.HandleFunc("POST /api/v1/client-errors", s.limited(s.errLim, s.clientError))
	return mux
}

// ---- helpers

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func errJSON(w http.ResponseWriter, code int, e string) {
	writeJSON(w, code, map[string]string{"error": e})
}

func fail(w http.ResponseWriter, r *http.Request, err error) {
	slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
	errJSON(w, 500, "internal")
}

// clientIP trusts X-Real-IP only from a loopback or private hop (nginx, or the docker gateway in front of it);
// safe because the port is published on host 127.0.0.1 only.
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip != nil && (ip.IsLoopback() || ip.IsPrivate()) {
		if v := r.Header.Get("X-Real-IP"); v != "" {
			return v
		}
	}
	return host
}

func (s *server) limited(l *limiter, h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !l.allow(clientIP(r)) {
			errJSON(w, 429, "rate_limited")
			return
		}
		h(w, r)
	}
}

// decode reads a JSON body of at most limit bytes; it writes the error itself. Requiring the JSON
// content type keeps cross-site form posts out (login CSRF).
func decode(w http.ResponseWriter, r *http.Request, limit int64, v any) bool {
	if !strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "application/json") {
		errJSON(w, 415, "unsupported_media_type")
		return false
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit)).Decode(v); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			errJSON(w, 413, "too_large")
		} else {
			errJSON(w, 400, "invalid_body")
		}
		return false
	}
	return true
}

func validPassword(w http.ResponseWriter, pw string) bool {
	if n := utf8.RuneCountInString(pw); n < 10 || n > 128 {
		errJSON(w, 400, "weak_password")
		return false
	}
	return true
}

type handler func(w http.ResponseWriter, r *http.Request, p principal)

// withAnySession resolves the session cookie; non-GET requests must also carry the matching X-CSRF-Token.
func (s *server) withAnySession(h handler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(sessionCookie)
		if err != nil || c.Value == "" {
			errJSON(w, 401, "unauthenticated")
			return
		}
		p, err := s.st.sessionPrincipal(r.Context(), hashToken(c.Value))
		if errors.Is(err, errNotFound) {
			errJSON(w, 401, "unauthenticated")
			return
		} else if err != nil {
			fail(w, r, err)
			return
		}
		if r.Method != http.MethodGet && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-CSRF-Token")), []byte(p.CSRF)) != 1 {
			errJSON(w, 403, "csrf")
			return
		}
		h(w, r, p)
	}
}

// withSession is withAnySession for verified users only.
func (s *server) withSession(h handler) http.HandlerFunc {
	return s.withAnySession(func(w http.ResponseWriter, r *http.Request, p principal) {
		if !p.EmailVerified {
			errJSON(w, 403, "email_unverified")
			return
		}
		h(w, r, p)
	})
}

func meJSON(p principal) map[string]any {
	return map[string]any{"user": map[string]string{"id": p.UserID, "email": p.Email}, "csrf": p.CSRF, "emailVerified": p.EmailVerified}
}

func (s *server) openSession(w http.ResponseWriter, r *http.Request, p principal) (principal, bool) {
	plain, hash := newToken()
	p.CSRF = randomString(32)
	if err := s.st.createSession(r.Context(), hash, p.UserID, p.CSRF, time.Now().Add(sessionTTL)); err != nil {
		fail(w, r, err)
		return p, false
	}
	age := int(sessionTTL.Seconds())
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: plain, Path: "/", MaxAge: age, HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode})
	http.SetCookie(w, &http.Cookie{Name: csrfCookie, Value: p.CSRF, Path: "/", MaxAge: age, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode})
	return p, true
}

func (s *server) clearCookies(w http.ResponseWriter) {
	for _, n := range []string{sessionCookie, csrfCookie} {
		http.SetCookie(w, &http.Cookie{Name: n, Path: "/", MaxAge: -1, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode})
	}
}

// sendToken mints a one-time token, stores only its hash and mails the link. Failures are logged
// without the link and never change the caller's response.
func (s *server) sendToken(ctx context.Context, p principal, kind string) {
	ttl, path, build := 48*time.Hour, "/app#/verify/", verifyMail
	if kind == "reset" {
		ttl, path, build = time.Hour, "/app#/reset/", resetMail
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	plain, hash := newToken()
	err := s.st.createEmailToken(ctx, p.UserID, kind, hash, time.Now().Add(ttl))
	if err == nil {
		m := build(s.cfg.PublicURL + path + plain)
		m.To = p.Email
		err = s.mail.send(ctx, m, kind)
	}
	if err != nil && !errors.Is(err, errNotSent) {
		slog.Warn("mail", "kind", kind, "err", err)
	}
}

// ---- auth

func (s *server) healthz(w http.ResponseWriter, r *http.Request) {
	_, _, total, err := s.st.usage(r.Context(), "")
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "storageBytes": total})
}

func (s *server) signup(w http.ResponseWriter, r *http.Request) {
	var in struct{ Email, Password string }
	if !decode(w, r, maxAuthBody, &in) || !validPassword(w, in.Password) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !strings.Contains(email, "@") || len(email) > 254 {
		errJSON(w, 400, "invalid_email")
		return
	}
	hash, err := hashPassword(in.Password)
	if err != nil {
		fail(w, r, err)
		return
	}
	// Without a mail key nobody could ever verify, so accounts start verified.
	p, err := s.st.createUser(r.Context(), email, hash, s.cfg.ResendKey == "")
	if errors.Is(err, errDuplicate) {
		errJSON(w, 409, "email_taken")
		return
	} else if err != nil {
		fail(w, r, err)
		return
	}
	if !p.EmailVerified {
		s.sendToken(r.Context(), p, "verify")
	}
	if p, ok := s.openSession(w, r, p); ok {
		writeJSON(w, 201, meJSON(p))
	}
}

func (s *server) login(w http.ResponseWriter, r *http.Request) {
	var in struct{ Email, Password string }
	if !decode(w, r, maxAuthBody, &in) {
		return
	}
	p, hash, err := s.st.userByEmail(r.Context(), in.Email)
	if errors.Is(err, errNotFound) {
		verifyPassword(s.dummy, in.Password)
		errJSON(w, 401, "invalid_credentials")
		return
	} else if err != nil {
		fail(w, r, err)
		return
	}
	if !verifyPassword(hash, in.Password) {
		errJSON(w, 401, "invalid_credentials")
		return
	}
	if p, ok := s.openSession(w, r, p); ok {
		writeJSON(w, 200, meJSON(p))
	}
}

func (s *server) logout(w http.ResponseWriter, r *http.Request, p principal) {
	c, _ := r.Cookie(sessionCookie)
	if err := s.st.revokeSession(r.Context(), hashToken(c.Value)); err != nil {
		fail(w, r, err)
		return
	}
	s.clearCookies(w)
	w.WriteHeader(204)
}

func (s *server) me(w http.ResponseWriter, r *http.Request, p principal) {
	writeJSON(w, 200, meJSON(p))
}

func (s *server) deleteMe(w http.ResponseWriter, r *http.Request, p principal) {
	var in struct{ Password string }
	if !decode(w, r, maxAuthBody, &in) {
		return
	}
	hash, err := s.st.passwordHash(r.Context(), p.UserID)
	if err != nil {
		fail(w, r, err)
		return
	}
	if !verifyPassword(hash, in.Password) {
		errJSON(w, 401, "invalid_credentials")
		return
	}
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	if err := s.st.deleteUser(r.Context(), p.UserID); err != nil {
		fail(w, r, err)
		return
	}
	s.clearCookies(w)
	w.WriteHeader(204)
}

// useToken burns a token of kind; false after the response was written.
func (s *server) useToken(w http.ResponseWriter, r *http.Request, token, kind string) (string, bool) {
	id, err := s.st.useEmailToken(r.Context(), hashToken(token), kind)
	if errors.Is(err, errNotFound) {
		errJSON(w, 400, "invalid_token")
		return "", false
	} else if err != nil {
		fail(w, r, err)
		return "", false
	}
	return id, true
}

func (s *server) verify(w http.ResponseWriter, r *http.Request) {
	var in struct{ Token string }
	if !decode(w, r, maxAuthBody, &in) {
		return
	}
	id, ok := s.useToken(w, r, in.Token, "verify")
	if !ok {
		return
	}
	if err := s.st.markVerified(r.Context(), id); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *server) resend(w http.ResponseWriter, r *http.Request, p principal) {
	if !p.EmailVerified {
		s.sendToken(r.Context(), p, "verify")
	}
	w.WriteHeader(204)
}

func (s *server) resetRequest(w http.ResponseWriter, r *http.Request) {
	var in struct{ Email string }
	if !decode(w, r, maxAuthBody, &in) {
		return
	}
	p, _, err := s.st.userByEmail(r.Context(), in.Email)
	if err == nil {
		// Off the request path so a known email does not answer slower than an unknown one.
		go s.sendToken(context.Background(), p, "reset")
	} else if !errors.Is(err, errNotFound) {
		fail(w, r, err)
		return
	}
	writeJSON(w, 202, map[string]bool{"mailEnabled": s.cfg.ResendKey != ""})
}

func (s *server) reset(w http.ResponseWriter, r *http.Request) {
	var in struct{ Token, Password string }
	if !decode(w, r, maxAuthBody, &in) || !validPassword(w, in.Password) {
		return
	}
	hash, err := hashPassword(in.Password)
	if err != nil {
		fail(w, r, err)
		return
	}
	id, ok := s.useToken(w, r, in.Token, "reset")
	if !ok {
		return
	}
	if err := s.st.resetPassword(r.Context(), id, hash); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(204)
}

// ---- client errors

// clientError logs a browser error report. No session or CSRF: it only writes a log line, and
// decode's JSON content-type check already keeps plain cross-site form posts out.
func (s *server) clientError(w http.ResponseWriter, r *http.Request) {
	var in struct{ Message, Stack, URL string }
	if !decode(w, r, maxErrorBody, &in) {
		return
	}
	slog.Warn("client error", "message", truncate(in.Message, 500), "stack", truncate(in.Stack, 2000), "url", truncate(in.URL, 300))
	w.WriteHeader(204)
}

// truncate cuts s to at most n bytes without splitting a UTF-8 character.
func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	for n > 0 && !utf8.RuneStart(s[n]) {
		n--
	}
	return s[:n]
}

// ---- projects

type projectInput struct {
	Name    *string         `json:"name"`
	Project json.RawMessage `json:"project"`
}

// check validates the parts that are present; it writes the 400 itself.
func (in *projectInput) check(w http.ResponseWriter) bool {
	if in.Name != nil {
		n := strings.TrimSpace(*in.Name)
		if c := utf8.RuneCountInString(n); c < 1 || c > 120 {
			errJSON(w, 400, "invalid_name")
			return false
		}
		in.Name = &n
	}
	if in.Project != nil {
		var p struct {
			Format  string          `json:"format"`
			Version int             `json:"version"`
			Layers  json.RawMessage `json:"layers"`
		}
		if json.Unmarshal(in.Project, &p) != nil || p.Format != "urban-dna-project" || p.Version != 1 || len(p.Layers) == 0 || p.Layers[0] != '[' {
			errJSON(w, 400, "invalid_project")
			return false
		}
	}
	return true
}

// fits checks the per-user and global quotas for adding delta bytes (and one more project if newProject).
func (s *server) fits(w http.ResponseWriter, r *http.Request, owner string, delta int64, newProject bool) bool {
	n, used, total, err := s.st.usage(r.Context(), owner)
	if err != nil {
		fail(w, r, err)
		return false
	}
	switch {
	case newProject && n >= maxUserProjects:
		errJSON(w, 409, "project_limit")
	case used+delta > maxUserBytes:
		errJSON(w, 409, "storage_limit")
	case total+delta > s.cfg.StorageCap:
		errJSON(w, 507, "server_full")
	default:
		return true
	}
	return false
}

func (s *server) listProjects(w http.ResponseWriter, r *http.Request, p principal) {
	list, err := s.st.listProjects(r.Context(), p.UserID)
	if err != nil {
		fail(w, r, err)
		return
	}
	for i := range list {
		list[i].ShareURL = s.shareURL(list[i].ShareToken)
	}
	writeJSON(w, 200, list)
}

func (s *server) createProject(w http.ResponseWriter, r *http.Request, p principal) {
	var in projectInput
	if !decode(w, r, maxProjectBody, &in) || !in.check(w) {
		return
	}
	if in.Name == nil || in.Project == nil {
		errJSON(w, 400, "missing_field")
		return
	}
	size := int64(len(in.Project))
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	if !s.fits(w, r, p.UserID, size, true) {
		return
	}
	id := randomString(12)
	if err := s.st.writeBody(id, in.Project); err != nil {
		fail(w, r, err)
		return
	}
	if err := s.st.insertProject(r.Context(), id, p.UserID, *in.Name, size); err != nil {
		os.Remove(s.st.bodyPath(id))
		fail(w, r, err)
		return
	}
	writeJSON(w, 201, map[string]string{"id": id})
}

func (s *server) getProject(w http.ResponseWriter, r *http.Request, p principal) {
	m, err := s.st.project(r.Context(), r.PathValue("id"), p.UserID)
	s.sendProject(w, r, m, err, true)
}

func (s *server) shared(w http.ResponseWriter, r *http.Request) {
	m, err := s.st.projectByShare(r.Context(), r.PathValue("token"))
	s.sendProject(w, r, m, err, false)
}

func (s *server) sendProject(w http.ResponseWriter, r *http.Request, m projectMeta, err error, owner bool) {
	if errors.Is(err, errNotFound) {
		errJSON(w, 404, "not_found")
		return
	} else if err != nil {
		fail(w, r, err)
		return
	}
	body, err := s.st.readBody(m.ID)
	if err != nil {
		fail(w, r, err)
		return
	}
	out := map[string]any{"name": m.Name, "project": json.RawMessage(body)}
	if owner {
		out["id"], out["shareUrl"] = m.ID, s.shareURL(m.ShareToken)
	}
	writeJSON(w, 200, out)
}

func (s *server) shareURL(token *string) *string {
	if token == nil {
		return nil
	}
	u := s.cfg.PublicURL + "/p/" + *token
	return &u
}

func (s *server) updateProject(w http.ResponseWriter, r *http.Request, p principal) {
	var in projectInput
	if !decode(w, r, maxProjectBody, &in) || !in.check(w) {
		return
	}
	id := r.PathValue("id")
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	m, err := s.st.project(r.Context(), id, p.UserID)
	if errors.Is(err, errNotFound) {
		errJSON(w, 404, "not_found")
		return
	} else if err != nil {
		fail(w, r, err)
		return
	}
	var size *int64
	if in.Project != nil {
		n := int64(len(in.Project))
		if !s.fits(w, r, p.UserID, n-m.SizeBytes, false) {
			return
		}
		if err := s.st.writeBody(id, in.Project); err != nil {
			fail(w, r, err)
			return
		}
		size = &n
	}
	if err := s.st.updateProject(r.Context(), id, p.UserID, in.Name, size); err != nil {
		fail(w, r, err)
		return
	}
	w.WriteHeader(204)
}

func (s *server) deleteProject(w http.ResponseWriter, r *http.Request, p principal) {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	if err := s.st.deleteProject(r.Context(), r.PathValue("id"), p.UserID); errors.Is(err, errNotFound) {
		errJSON(w, 404, "not_found")
	} else if err != nil {
		fail(w, r, err)
	} else {
		w.WriteHeader(204)
	}
}

func (s *server) share(w http.ResponseWriter, r *http.Request, p principal) {
	t := randomString(32) // a new token each time, so re-sharing kills the old link
	s.setShare(w, r, p, &t)
}

func (s *server) unshare(w http.ResponseWriter, r *http.Request, p principal) {
	s.setShare(w, r, p, nil)
}

func (s *server) setShare(w http.ResponseWriter, r *http.Request, p principal, token *string) {
	if err := s.st.setShare(r.Context(), r.PathValue("id"), p.UserID, token); errors.Is(err, errNotFound) {
		errJSON(w, 404, "not_found")
	} else if err != nil {
		fail(w, r, err)
	} else {
		writeJSON(w, 200, map[string]*string{"shareUrl": s.shareURL(token)})
	}
}
