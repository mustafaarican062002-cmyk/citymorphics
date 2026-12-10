package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
)

const testProject = `{"format":"urban-dna-project","version":1,"layers":[{"id":"a","data":{"type":"FeatureCollection","features":[]}}]}`

type fakeMail struct {
	mu   sync.Mutex
	sent []message
}

func (f *fakeMail) send(_ context.Context, m message, _ string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sent = append(f.sent, m)
	return nil
}

type tenv struct {
	t   *testing.T
	srv *server
	h   http.Handler
}

func newEnv(t *testing.T, resendKey string, m sender) *tenv {
	st, err := openStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.db.Close() })
	s := newServer(st, config{PublicURL: "https://city.test", ResendKey: resendKey, StorageCap: 1 << 30}, m)
	return &tenv{t, s, s.routes()}
}

type client struct {
	e      *tenv
	cookie *http.Cookie
	csrf   string
}

func (e *tenv) do(method, path, body string, c *client) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if c != nil {
		req.AddCookie(c.cookie)
		req.Header.Set("X-CSRF-Token", c.csrf)
	}
	req.RemoteAddr = "192.0.2.1:1234"
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, req)
	return w
}

func (e *tenv) signup(email string) *client {
	w := e.do("POST", "/api/v1/auth/signup", `{"email":"`+email+`","password":"correct horse battery"}`, nil)
	if w.Code != 201 {
		e.t.Fatalf("signup %d %s", w.Code, w.Body)
	}
	var me struct{ CSRF string }
	json.Unmarshal(w.Body.Bytes(), &me)
	for _, c := range w.Result().Cookies() {
		if c.Name == sessionCookie {
			return &client{e, c, me.CSRF}
		}
	}
	e.t.Fatal("no session cookie")
	return nil
}

func (c *client) req(method, path, body string) *httptest.ResponseRecorder {
	return c.e.do(method, path, body, c)
}

func errCode(w *httptest.ResponseRecorder) string {
	var v struct{ Error string }
	json.Unmarshal(w.Body.Bytes(), &v)
	return v.Error
}

func (c *client) create(name string) string {
	w := c.req("POST", "/api/v1/projects", `{"name":"`+name+`","project":`+testProject+`}`)
	if w.Code != 201 {
		c.e.t.Fatalf("create %d %s", w.Code, w.Body)
	}
	var v struct{ ID string }
	json.Unmarshal(w.Body.Bytes(), &v)
	return v.ID
}

func TestLoginAnswersAlikeForUnknownEmailAndWrongPassword(t *testing.T) {
	e := newEnv(t, "", logMail{})
	e.signup("a@x.org")
	if w := e.do("POST", "/api/v1/auth/signup", `{"email":"A@x.org","password":"correct horse battery"}`, nil); w.Code != 409 {
		t.Fatalf("duplicate signup %d", w.Code)
	}
	wrong := e.do("POST", "/api/v1/auth/login", `{"email":"a@x.org","password":"wrong password!"}`, nil)
	unknown := e.do("POST", "/api/v1/auth/login", `{"email":"b@x.org","password":"wrong password!"}`, nil)
	if wrong.Code != 401 || unknown.Code != 401 || wrong.Body.String() != unknown.Body.String() {
		t.Fatalf("wrong %d %s, unknown %d %s", wrong.Code, wrong.Body, unknown.Code, unknown.Body)
	}
	if w := e.do("POST", "/api/v1/auth/login", `{"email":" A@X.org ","password":"correct horse battery"}`, nil); w.Code != 200 {
		t.Fatalf("login %d", w.Code)
	}
	if w := e.do("POST", "/api/v1/auth/signup", `{"email":"c@x.org","password":"short"}`, nil); errCode(w) != "weak_password" {
		t.Fatalf("weak password %d", w.Code)
	}
}

func TestLoginRateLimit(t *testing.T) {
	e := newEnv(t, "", logMail{})
	var w *httptest.ResponseRecorder
	for range limitMax + 1 {
		w = e.do("POST", "/api/v1/auth/login", `{"email":"x@x.org","password":"whatever12345"}`, nil)
	}
	if w.Code != 429 {
		t.Fatalf("got %d", w.Code)
	}
}

func TestCSRFAndSession(t *testing.T) {
	e := newEnv(t, "", logMail{})
	c := e.signup("a@x.org")
	if w := c.req("GET", "/api/v1/me", ""); w.Code != 200 {
		t.Fatalf("me %d", w.Code)
	}
	noCSRF := &client{e, c.cookie, ""}
	if w := noCSRF.req("POST", "/api/v1/projects", `{"name":"x","project":`+testProject+`}`); errCode(w) != "csrf" {
		t.Fatalf("no csrf %d", w.Code)
	}
	if w := e.do("GET", "/api/v1/projects", "", nil); w.Code != 401 {
		t.Fatalf("anon %d", w.Code)
	}
	if w := c.req("POST", "/api/v1/auth/logout", ""); w.Code != 204 {
		t.Fatalf("logout %d", w.Code)
	}
	if w := c.req("GET", "/api/v1/me", ""); w.Code != 401 {
		t.Fatalf("after logout %d", w.Code)
	}
}

func TestProjectsAreOwnedAndShareable(t *testing.T) {
	e := newEnv(t, "", logMail{})
	a, b := e.signup("a@x.org"), e.signup("b@x.org")
	id := a.create("Kızılay")

	for _, m := range []string{"GET", "DELETE"} {
		if w := b.req(m, "/api/v1/projects/"+id, ""); w.Code != 404 {
			t.Fatalf("B %s %d", m, w.Code)
		}
	}
	if w := b.req("PUT", "/api/v1/projects/"+id, `{"name":"stolen"}`); w.Code != 404 {
		t.Fatalf("B PUT %d", w.Code)
	}
	if w := b.req("POST", "/api/v1/projects/"+id+"/share", ""); w.Code != 404 {
		t.Fatalf("B share %d", w.Code)
	}
	if w := b.req("GET", "/api/v1/projects", ""); w.Body.String() != "[]\n" {
		t.Fatalf("B list %s", w.Body)
	}

	if w := a.req("PUT", "/api/v1/projects/"+id, `{"name":"  Çankaya  "}`); w.Code != 204 {
		t.Fatalf("rename %d", w.Code)
	}
	w := a.req("GET", "/api/v1/projects/"+id, "")
	var got struct {
		Name     string
		Project  json.RawMessage
		ShareURL *string
	}
	json.Unmarshal(w.Body.Bytes(), &got)
	if got.Name != "Çankaya" || string(got.Project) != testProject || got.ShareURL != nil {
		t.Fatalf("get %s", w.Body)
	}

	w = a.req("POST", "/api/v1/projects/"+id+"/share", "")
	var sh struct{ ShareURL string }
	json.Unmarshal(w.Body.Bytes(), &sh)
	token := strings.TrimPrefix(sh.ShareURL, "https://city.test/p/")
	if w.Code != 200 || token == sh.ShareURL || token == "" {
		t.Fatalf("share %d %s", w.Code, w.Body)
	}
	if w := a.req("GET", "/api/v1/projects", ""); !strings.Contains(w.Body.String(), sh.ShareURL) {
		t.Fatalf("list lacks share url: %s", w.Body)
	}
	w = e.do("GET", "/api/v1/shared/"+token, "", nil)
	if w.Code != 200 || strings.Contains(w.Body.String(), id) || strings.Contains(w.Body.String(), "shareUrl") || !strings.Contains(w.Body.String(), "Çankaya") {
		t.Fatalf("shared %d %s", w.Code, w.Body)
	}
	if w := a.req("DELETE", "/api/v1/projects/"+id+"/share", ""); w.Code != 200 {
		t.Fatalf("unshare %d", w.Code)
	}
	if w := e.do("GET", "/api/v1/shared/"+token, "", nil); w.Code != 404 {
		t.Fatalf("old link %d", w.Code)
	}

	if w := a.req("DELETE", "/api/v1/projects/"+id, ""); w.Code != 204 {
		t.Fatalf("delete %d", w.Code)
	}
	if _, err := os.Stat(e.srv.st.bodyPath(id)); !os.IsNotExist(err) {
		t.Fatalf("file left: %v", err)
	}
}

func TestProjectValidationAndLimits(t *testing.T) {
	e := newEnv(t, "", logMail{})
	a := e.signup("a@x.org")
	for _, body := range []string{
		`{"name":"x","project":{"format":"other","version":1,"layers":[]}}`,
		`{"name":"x","project":{"format":"urban-dna-project","version":2,"layers":[]}}`,
		`{"name":"x","project":{"format":"urban-dna-project","version":1,"layers":{}}}`,
		`{"name":"","project":` + testProject + `}`,
		`{"name":"x"}`,
	} {
		if w := a.req("POST", "/api/v1/projects", body); w.Code != 400 {
			t.Fatalf("%s: %d", body, w.Code)
		}
	}
	big := `{"name":"x","project":{"format":"urban-dna-project","version":1,"layers":[],"pad":"` + strings.Repeat("a", maxProjectBody) + `"}}`
	if w := a.req("POST", "/api/v1/projects", big); w.Code != 413 {
		t.Fatalf("big %d", w.Code)
	}
	e.srv.cfg.StorageCap = int64(len(testProject)) * 2
	a.create("one")
	a.create("two")
	if w := a.req("POST", "/api/v1/projects", `{"name":"three","project":`+testProject+`}`); w.Code != 507 {
		t.Fatalf("cap %d", w.Code)
	}
}

func TestUnverifiedUserCannotSaveUntilVerified(t *testing.T) {
	m := &fakeMail{}
	e := newEnv(t, "key", m)
	a := e.signup("a@x.org")
	if w := a.req("GET", "/api/v1/projects", ""); errCode(w) != "email_unverified" {
		t.Fatalf("unverified %d", w.Code)
	}
	if len(m.sent) != 1 {
		t.Fatalf("mails %d", len(m.sent))
	}
	tok := m.sent[0].Text[strings.Index(m.sent[0].Text, "/#/verify/")+len("/#/verify/"):]
	tok = tok[:strings.IndexByte(tok, '\n')]
	if w := e.do("POST", "/api/v1/auth/verify", `{"token":"`+tok+`"}`, nil); w.Code != 204 {
		t.Fatalf("verify %d", w.Code)
	}
	if w := e.do("POST", "/api/v1/auth/verify", `{"token":"`+tok+`"}`, nil); w.Code != 400 {
		t.Fatalf("reuse %d", w.Code)
	}
	if w := a.req("GET", "/api/v1/projects", ""); w.Code != 200 {
		t.Fatalf("verified %d", w.Code)
	}
}

func TestPasswordResetEndsSessions(t *testing.T) {
	m := &fakeMail{}
	e := newEnv(t, "key", m)
	a := e.signup("a@x.org")
	e.srv.sendToken(context.Background(), principal{UserID: mustUser(t, e, "a@x.org"), Email: "a@x.org"}, "reset")
	last := m.sent[len(m.sent)-1].Text
	tok := last[strings.Index(last, "/#/reset/")+len("/#/reset/"):]
	tok = tok[:strings.IndexByte(tok, '\n')]
	if w := e.do("POST", "/api/v1/auth/reset", `{"token":"`+tok+`","password":"a brand new password"}`, nil); w.Code != 204 {
		t.Fatalf("reset %d %s", w.Code, w.Body)
	}
	if w := a.req("GET", "/api/v1/me", ""); w.Code != 401 {
		t.Fatalf("old session %d", w.Code)
	}
	if w := e.do("POST", "/api/v1/auth/login", `{"email":"a@x.org","password":"a brand new password"}`, nil); w.Code != 200 {
		t.Fatalf("login new %d", w.Code)
	}
}

func mustUser(t *testing.T, e *tenv, email string) string {
	p, _, err := e.srv.st.userByEmail(context.Background(), email)
	if err != nil {
		t.Fatal(err)
	}
	return p.UserID
}

func TestDeleteAccountRemovesEverything(t *testing.T) {
	e := newEnv(t, "", logMail{})
	a := e.signup("a@x.org")
	id := a.create("x")
	if w := a.req("DELETE", "/api/v1/me", `{"password":"wrong password!!"}`); w.Code != 401 {
		t.Fatalf("wrong pw %d", w.Code)
	}
	if w := a.req("DELETE", "/api/v1/me", `{"password":"correct horse battery"}`); w.Code != 204 {
		t.Fatalf("delete %d", w.Code)
	}
	if _, err := os.Stat(e.srv.st.bodyPath(id)); !os.IsNotExist(err) {
		t.Fatalf("file left: %v", err)
	}
	if w := e.do("POST", "/api/v1/auth/login", `{"email":"a@x.org","password":"correct horse battery"}`, nil); w.Code != 401 {
		t.Fatalf("login after delete %d", w.Code)
	}
	if _, _, total, _ := e.srv.st.usage(context.Background(), ""); total != 0 {
		t.Fatal("projects left")
	}
}

func TestClientErrors(t *testing.T) {
	e := newEnv(t, "", logMail{})
	if w := e.do("POST", "/api/v1/client-errors", `{"message":"boom","stack":"at x","url":"https://city.test/"}`, nil); w.Code != 204 {
		t.Fatalf("valid %d %s", w.Code, w.Body)
	}
	if w := e.do("POST", "/api/v1/client-errors", `{"message":`, nil); w.Code != 400 {
		t.Fatalf("bad json %d", w.Code)
	}
	if w := e.do("POST", "/api/v1/client-errors", `{"message":"`+strings.Repeat("x", maxErrorBody)+`"}`, nil); w.Code != 413 {
		t.Fatalf("too large %d", w.Code)
	}
	var w *httptest.ResponseRecorder
	for range limitMax {
		w = e.do("POST", "/api/v1/client-errors", `{}`, nil)
	}
	if w.Code != 429 {
		t.Fatalf("rate limit %d", w.Code)
	}
	if got := truncate("aç", 2); got != "a" {
		t.Fatalf("truncate split a rune: %q", got)
	}
}
