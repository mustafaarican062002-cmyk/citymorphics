package main

import (
	"compress/gzip"
	"context"
	"database/sql"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

var (
	errNotFound  = errors.New("not found")
	errDuplicate = errors.New("duplicate")
)

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  email_verified INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash BLOB PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tokens (
  token_hash BLOB PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  share_token TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS projects_owner ON projects(owner_id);
`

type store struct {
	db  *sql.DB
	dir string // project bodies live in dir/projects/<id>.json.gz
}

func openStore(dir string) (*store, error) {
	if err := os.MkdirAll(filepath.Join(dir, "projects"), 0o750); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", "file:"+filepath.Join(dir, "city.db")+"?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1) // shortcut: one writer connection; fine for this load, switch to a reader pool if reads queue up
	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, err
	}
	return &store{db: db, dir: dir}, nil
}

type principal struct {
	UserID, Email, CSRF string
	EmailVerified       bool
}

func now() int64 { return time.Now().Unix() }

func (s *store) createUser(ctx context.Context, email, hash string, verified bool) (principal, error) {
	p := principal{UserID: randomString(12), Email: email, EmailVerified: verified}
	_, err := s.db.ExecContext(ctx, `INSERT INTO users (id,email,password_hash,email_verified,created_at) VALUES (?,?,?,?,?)`, p.UserID, email, hash, verified, now())
	if err != nil && strings.Contains(err.Error(), "UNIQUE") {
		return p, errDuplicate
	}
	return p, err
}

func (s *store) userByEmail(ctx context.Context, email string) (principal, string, error) {
	var p principal
	var hash string
	err := s.db.QueryRowContext(ctx, `SELECT id,email,email_verified,password_hash FROM users WHERE email=?`, strings.ToLower(strings.TrimSpace(email))).Scan(&p.UserID, &p.Email, &p.EmailVerified, &hash)
	if errors.Is(err, sql.ErrNoRows) {
		return p, "", errNotFound
	}
	return p, hash, err
}

func (s *store) passwordHash(ctx context.Context, userID string) (string, error) {
	var hash string
	err := s.db.QueryRowContext(ctx, `SELECT password_hash FROM users WHERE id=?`, userID).Scan(&hash)
	return hash, err
}

func (s *store) createSession(ctx context.Context, hash []byte, userID, csrf string, exp time.Time) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE expires_at<?`, now()); err != nil {
		return err
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO sessions (token_hash,user_id,csrf,expires_at) VALUES (?,?,?,?)`, hash, userID, csrf, exp.Unix())
	return err
}

func (s *store) sessionPrincipal(ctx context.Context, hash []byte) (principal, error) {
	var p principal
	err := s.db.QueryRowContext(ctx, `SELECT u.id,u.email,u.email_verified,s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?`, hash, now()).Scan(&p.UserID, &p.Email, &p.EmailVerified, &p.CSRF)
	if errors.Is(err, sql.ErrNoRows) {
		return p, errNotFound
	}
	return p, err
}

func (s *store) revokeSession(ctx context.Context, hash []byte) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE token_hash=?`, hash)
	return err
}

func (s *store) createEmailToken(ctx context.Context, userID, kind string, hash []byte, exp time.Time) error {
	if _, err := s.db.ExecContext(ctx, `DELETE FROM tokens WHERE expires_at<? OR (user_id=? AND kind=?)`, now(), userID, kind); err != nil {
		return err
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO tokens (token_hash,user_id,kind,expires_at) VALUES (?,?,?,?)`, hash, userID, kind, exp.Unix())
	return err
}

// useEmailToken burns a live token of kind and returns its user.
func (s *store) useEmailToken(ctx context.Context, hash []byte, kind string) (string, error) {
	var id string
	err := s.db.QueryRowContext(ctx, `DELETE FROM tokens WHERE token_hash=? AND kind=? AND expires_at>? RETURNING user_id`, hash, kind, now()).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return "", errNotFound
	}
	return id, err
}

func (s *store) markVerified(ctx context.Context, userID string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE users SET email_verified=1 WHERE id=?`, userID)
	return err
}

// resetPassword sets the hash and ends every session of the user.
func (s *store) resetPassword(ctx context.Context, userID, hash string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `UPDATE users SET password_hash=? WHERE id=?`, hash, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM sessions WHERE user_id=?`, userID); err != nil {
		return err
	}
	return tx.Commit()
}

// deleteUser removes the user (rows cascade) and then the project files.
func (s *store) deleteUser(ctx context.Context, userID string) error {
	ids, err := s.projectIDs(ctx, userID)
	if err != nil {
		return err
	}
	if _, err := s.db.ExecContext(ctx, `DELETE FROM users WHERE id=?`, userID); err != nil {
		return err
	}
	for _, id := range ids {
		os.Remove(s.bodyPath(id))
	}
	return nil
}

type projectMeta struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	SizeBytes  int64   `json:"sizeBytes"`
	ShareToken *string `json:"-"`
	ShareURL   *string `json:"shareUrl"`
	Shared     bool    `json:"shared"`
	UpdatedAt  int64   `json:"updatedAt"`
}

func (s *store) projectIDs(ctx context.Context, owner string) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM projects WHERE owner_id=?`, owner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (s *store) listProjects(ctx context.Context, owner string) ([]projectMeta, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id,name,size_bytes,share_token,updated_at FROM projects WHERE owner_id=? ORDER BY updated_at DESC`, owner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []projectMeta{}
	for rows.Next() {
		var m projectMeta
		if err := rows.Scan(&m.ID, &m.Name, &m.SizeBytes, &m.ShareToken, &m.UpdatedAt); err != nil {
			return nil, err
		}
		m.Shared = m.ShareToken != nil
		out = append(out, m)
	}
	return out, rows.Err()
}

// usage returns the owner's project count and bytes, and the bytes of all projects.
func (s *store) usage(ctx context.Context, owner string) (n int, bytes, total int64, err error) {
	err = s.db.QueryRowContext(ctx, `SELECT COUNT(*) FILTER (WHERE owner_id=?), COALESCE(SUM(size_bytes) FILTER (WHERE owner_id=?),0), COALESCE(SUM(size_bytes),0) FROM projects`, owner, owner).Scan(&n, &bytes, &total)
	return
}

func (s *store) project(ctx context.Context, id, owner string) (projectMeta, error) {
	return s.scanProject(s.db.QueryRowContext(ctx, `SELECT id,name,size_bytes,share_token,updated_at FROM projects WHERE id=? AND owner_id=?`, id, owner))
}

func (s *store) projectByShare(ctx context.Context, token string) (projectMeta, error) {
	return s.scanProject(s.db.QueryRowContext(ctx, `SELECT id,name,size_bytes,share_token,updated_at FROM projects WHERE share_token=?`, token))
}

func (s *store) scanProject(row *sql.Row) (projectMeta, error) {
	var m projectMeta
	err := row.Scan(&m.ID, &m.Name, &m.SizeBytes, &m.ShareToken, &m.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return m, errNotFound
	}
	m.Shared = m.ShareToken != nil
	return m, err
}

func (s *store) insertProject(ctx context.Context, id, owner, name string, size int64) error {
	t := now()
	_, err := s.db.ExecContext(ctx, `INSERT INTO projects (id,owner_id,name,size_bytes,created_at,updated_at) VALUES (?,?,?,?,?,?)`, id, owner, name, size, t, t)
	return err
}

// updateProject changes the name and/or size of an owned project; nil leaves a field as is.
func (s *store) updateProject(ctx context.Context, id, owner string, name *string, size *int64) error {
	res, err := s.db.ExecContext(ctx, `UPDATE projects SET name=COALESCE(?,name), size_bytes=COALESCE(?,size_bytes), updated_at=? WHERE id=? AND owner_id=?`, name, size, now(), id, owner)
	return affected(res, err)
}

func (s *store) setShare(ctx context.Context, id, owner string, token *string) error {
	res, err := s.db.ExecContext(ctx, `UPDATE projects SET share_token=? WHERE id=? AND owner_id=?`, token, id, owner)
	return affected(res, err)
}

func (s *store) deleteProject(ctx context.Context, id, owner string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM projects WHERE id=? AND owner_id=?`, id, owner)
	if err = affected(res, err); err == nil {
		os.Remove(s.bodyPath(id))
	}
	return err
}

func affected(res sql.Result, err error) error {
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return errNotFound
	}
	return nil
}

func (s *store) bodyPath(id string) string { return filepath.Join(s.dir, "projects", id+".json.gz") }

// writeBody gzips raw to a temp file and renames it into place, so a crash never leaves half a project.
func (s *store) writeBody(id string, raw []byte) error {
	f, err := os.CreateTemp(filepath.Join(s.dir, "projects"), id+".*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name()) // no-op after a successful rename
	zw := gzip.NewWriter(f)
	if _, err := zw.Write(raw); err != nil {
		f.Close()
		return err
	}
	if err := zw.Close(); err != nil {
		f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	return os.Rename(f.Name(), s.bodyPath(id))
}

func (s *store) readBody(id string) ([]byte, error) {
	f, err := os.Open(s.bodyPath(id))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	zr, err := gzip.NewReader(f)
	if err != nil {
		return nil, err
	}
	return io.ReadAll(zr)
}
