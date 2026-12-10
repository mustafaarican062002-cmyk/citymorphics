import { Icon } from './icons.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { api, clearCsrf, errorText } from './api.js';

function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => {
      if (d.open) d.close();
    };
  }, []);
  return (
    <dialog ref={ref} className="account-modal" onClose={onClose} aria-label={title}>
      <div className="account-modal-head">
        <h2>{title}</h2>
        <button type="button" className="account-close" onClick={onClose} aria-label="Kapat">
          <Icon name="close" size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function Privacy() {
  return (
    <div className="account-privacy">
      <p>
        <b>Data controller:</b> RustAPI Cloud (city.rustapi.cloud).
      </p>
      <p>
        <b>What we store:</b> your email address, a one-way hash of your password (argon2id), the projects you save to
        your account (uploaded layers, drawn areas, analysis results) and the share links you create. Without an account
        nothing is stored; your data stays in your browser.
      </p>
      <p>
        <b>Why:</b> only to give you your account and your projects. Data is not sold or used for advertising.
      </p>
      <p>
        <b>Who can see it:</b> your projects are visible only to you. If you create a share link for a project, anyone
        with the link can view that project read-only. Turning sharing off disables the link.
      </p>
      <p>
        <b>Data sources:</b> Microsoft, WorldPop, OpenStreetMap/Overpass and Copernicus requests go through our server;
        Open-Meteo and basemap tile (OpenFreeMap) requests go directly from your browser. These requests can include the
        location or boundary of your study area.
      </p>
      <p>
        <b>Deletion:</b> "Delete account" in the account menu deletes your account and all your projects immediately.
        Deleted data stays in server backups for at most 7 more days, then leaves the backups too.
      </p>
    </div>
  );
}

function AuthForm({ mode, setMode, resetToken, onAuth }) {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [error, setError] = useState(''),
    [info, setInfo] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      if (mode === 'forgot') {
        const r = await api('POST', '/auth/reset/request', { email });
        setInfo(
          r?.mailEnabled
            ? 'If an account exists for this address, a reset link has been sent.'
            : 'Password reset email is not available yet.',
        );
      } else if (mode === 'reset') {
        await api('POST', '/auth/reset', { token: resetToken, password });
        setPassword('');
        setMode('login');
        setInfo('Your password has been changed. Sign in with your new password.');
      } else onAuth(await api('POST', mode === 'signup' ? '/auth/signup' : '/auth/login', { email, password }), mode);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  const submitLabel = { login: 'Sign in', signup: 'Create account', forgot: 'Send link', reset: 'Change password' }[
    mode
  ];
  return (
    <form className="account-form" onSubmit={submit}>
      {mode !== 'reset' && (
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
      )}
      {mode !== 'forgot' && (
        <label>
          {mode === 'reset' ? 'New password' : 'Password'}
          <input
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={mode === 'login' ? undefined : 10}
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      )}
      {mode === 'signup' && (
        <p className="account-note">
          Use at least 10 characters. By creating an account you accept the privacy note below.
        </p>
      )}
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <p className="account-info" role="status">
          {info}
        </p>
      )}
      <button className="btn primary block" disabled={busy}>
        {busy ? 'Please wait…' : submitLabel}
      </button>
      <div className="account-links">
        {mode !== 'login' && (
          <button type="button" onClick={() => setMode('login')}>
            Sign in
          </button>
        )}
        {mode !== 'signup' && (
          <button type="button" onClick={() => setMode('signup')}>
            Create account
          </button>
        )}
        {mode === 'login' && (
          <button type="button" onClick={() => setMode('forgot')}>
            Forgot password
          </button>
        )}
      </div>
      {mode === 'signup' && (
        <details className="account-privacy-inline">
          <summary>Privacy note</summary>
          <Privacy />
        </details>
      )}
    </form>
  );
}

function SaveForm({ onSave }) {
  const [name, setName] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSave(name.trim());
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <form className="account-form" onSubmit={submit}>
      <label>
        Project name
        <input
          required
          maxLength={120}
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Kızılay density study"
        />
      </label>
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary block" disabled={busy || !name.trim()}>
        {busy ? 'Saving…' : 'Save to my account'}
      </button>
    </form>
  );
}

function ProjectsList({ current, onOpen, onDeleted }) {
  const [list, setList] = useState(null),
    [error, setError] = useState(''),
    [info, setInfo] = useState('');
  const load = () =>
    api('GET', '/projects')
      .then(setList)
      .catch((err) => setError(errorText(err)));
  useEffect(() => {
    load();
  }, []);
  async function act(fn) {
    setError('');
    setInfo('');
    try {
      await fn();
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }
  const copy = (url) =>
    navigator.clipboard.writeText(url).then(
      () => setInfo('Share link copied.'),
      () => setInfo(url),
    );
  if (!list) return <p className="account-note">{error || 'Loading…'}</p>;
  return (
    <div className="account-projects">
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}
      {info && (
        <p className="account-info" role="status">
          {info}
        </p>
      )}
      {!list.length && (
        <p className="account-note">No saved projects yet. Prepare a study area and use "Save" in the top bar.</p>
      )}
      {list.map((p) => (
        <div className={'account-project' + (current?.id === p.id ? ' is-current' : '')} key={p.id}>
          <input
            aria-label="Project name"
            defaultValue={p.name}
            maxLength={120}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== p.name) act(() => api('PUT', '/projects/' + p.id, { name }));
            }}
          />
          <small>
            {new Date(p.updatedAt * 1000).toLocaleString('en-GB')} · {(p.sizeBytes / 1048576).toFixed(1)} MB
            {p.shared ? ' · shared' : ''}
          </small>
          <div className="account-project-actions">
            <button type="button" onClick={() => act(() => onOpen(p))}>
              Open
            </button>
            {p.shared ? (
              <>
                <button type="button" onClick={() => copy(p.shareUrl)}>
                  Linki kopyala
                </button>
                <button type="button" onClick={() => act(() => api('DELETE', '/projects/' + p.id + '/share'))}>
                  Turn off sharing
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => act(async () => copy((await api('POST', '/projects/' + p.id + '/share')).shareUrl))}
              >
                Create share link
              </button>
            )}
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (confirm(`Delete "${p.name}"? This cannot be undone.`))
                  act(async () => {
                    await api('DELETE', '/projects/' + p.id);
                    onDeleted(p.id);
                  });
              }}
            >
              Delete
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

function DeleteAccount({ onDeleted }) {
  const [password, setPassword] = useState(''),
    [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      await api('DELETE', '/me', { password });
      onDeleted();
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <form className="account-form" onSubmit={submit}>
      <p className="account-note">
        Your account and all saved projects are deleted immediately. This cannot be undone.
      </p>
      <label>
        Your password
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && (
        <p className="account-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn danger block">Delete account permanently</button>
    </form>
  );
}

// AccountBar renders the account controls in the top bar and owns the account dialogs.
export function AccountBar({ buildSnapshot, restoreProject, setMessage, current, setCurrent, shared, leaveShared }) {
  const [me, setMe] = useState(null),
    [dialog, setDialog] = useState(null),
    [resetToken, setResetToken] = useState(''),
    [pendingSave, setPendingSave] = useState(false),
    menuRef = useRef(null);
  useEffect(() => {
    api('GET', '/me')
      .then(setMe)
      .catch(() => {});
    // The landing page links here with #/login, #/signup, #/projects and #/privacy.
    const open = location.hash.match(/^#\/(login|signup|projects|privacy)$/);
    if (open) {
      history.replaceState(null, '', location.pathname + location.search);
      setDialog(open[1]);
      return;
    }
    const m = location.hash.match(/^#\/(verify|reset)\/([\w-]+)$/);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (m[1] === 'reset') {
      setResetToken(m[2]);
      setDialog('reset');
      return;
    }
    api('POST', '/auth/verify', { token: m[2] })
      .then(() => {
        setMessage('Your email address is verified.');
        return api('GET', '/me').then(setMe);
      })
      .catch((err) => setMessage(errorText(err)));
  }, []);
  const close = () => {
    setDialog(null);
    setPendingSave(false);
  };
  const closeMenu = () => {
    if (menuRef.current) menuRef.current.open = false;
  };

  function onAuth(data, mode) {
    setMe(data);
    setDialog(null);
    if (!data.emailVerified) {
      setPendingSave(false);
      setMessage(
        mode === 'signup'
          ? 'Account created. To save, verify your address with the link we emailed you.'
          : errorText({ code: 'email_unverified' }),
      );
      return;
    }
    setMessage(mode === 'signup' ? 'Account created.' : 'Signed in.');
    if (pendingSave) {
      setPendingSave(false);
      setDialog('save');
    }
  }

  async function save() {
    if (!me) {
      setPendingSave(true);
      setDialog('login');
      return;
    }
    if (!me.emailVerified) {
      setMessage(errorText({ code: 'email_unverified' }));
      return;
    }
    if (!current || shared) {
      setDialog('save');
      return;
    }
    try {
      await api('PUT', '/projects/' + current.id, { project: buildSnapshot() });
      setMessage(`"${current.name}" saved to your account.`);
    } catch (err) {
      setMessage(errorText(err));
    }
  }

  async function saveNew(name) {
    const r = await api('POST', '/projects', { name, project: buildSnapshot() });
    setCurrent({ id: r.id, name });
    if (shared) leaveShared();
    setDialog(null);
    setMessage(`"${name}" saved to your account.`);
  }

  async function openProject(p) {
    const data = await api('GET', '/projects/' + p.id);
    restoreProject(data.project);
    setCurrent({ id: p.id, name: data.name });
    if (shared) leaveShared();
    setDialog(null);
    setMessage(`"${data.name}" opened.`);
  }

  async function logout() {
    closeMenu();
    try {
      await api('POST', '/auth/logout');
    } catch {
      /* the session is gone either way */
    }
    clearCsrf();
    setMe(null);
    setCurrent(null);
    setMessage('Signed out.');
  }

  const titles = {
    login: 'Sign in',
    signup: 'Create account',
    forgot: 'Forgot password',
    reset: 'Set a new password',
    save: 'Save project to your account',
    projects: 'My projects',
    privacy: 'Privacy note',
    'delete-account': 'Delete account',
  };
  const authMode = ['login', 'signup', 'forgot', 'reset'].includes(dialog);
  return (
    <>
      {me && (
        <button
          className="btn ghost"
          onClick={() => setDialog('projects')}
          aria-label="My projects"
          title="My projects"
        >
          <Icon name="projects" size={16} />
          <span>My projects</span>
        </button>
      )}
      <button
        className="btn primary"
        onClick={save}
        title={current && !shared ? `Saves over "${current.name}"` : 'Saves as a new project in your account'}
      >
        {shared ? 'Save a copy' : 'Save'}
      </button>
      {me ? (
        <details className="account-menu" ref={menuRef}>
          <summary aria-label={'Account: ' + me.user.email}>
            <span className="account-avatar" aria-hidden="true">
              {me.user.email[0]}
            </span>
            <span className="account-email">{me.user.email}</span>
          </summary>
          <div className="account-menu-list">
            <button
              type="button"
              onClick={() => {
                closeMenu();
                setDialog('privacy');
              }}
            >
              Privacy note
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                setDialog('delete-account');
              }}
            >
              Delete account
            </button>
            <button type="button" onClick={logout}>
              Sign out
            </button>
          </div>
        </details>
      ) : (
        <button className="btn ghost" onClick={() => setDialog('login')}>
          Sign in
        </button>
      )}
      {dialog && (
        <Modal title={titles[dialog]} onClose={close}>
          {authMode && <AuthForm mode={dialog} setMode={setDialog} resetToken={resetToken} onAuth={onAuth} />}
          {dialog === 'save' && <SaveForm onSave={saveNew} />}
          {dialog === 'projects' && (
            <ProjectsList
              current={current}
              onOpen={openProject}
              onDeleted={(id) => {
                if (current?.id === id) setCurrent(null);
              }}
            />
          )}
          {dialog === 'privacy' && <Privacy />}
          {dialog === 'delete-account' && (
            <DeleteAccount
              onDeleted={() => {
                clearCsrf();
                setMe(null);
                setCurrent(null);
                setDialog(null);
                setMessage('Your account and projects have been deleted.');
              }}
            />
          )}
        </Modal>
      )}
    </>
  );
}
