import { Icon } from "./icons.jsx";
import React, { useEffect, useRef, useState } from 'react';
import { api, clearCsrf, errorText } from './api.js';

function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; d.showModal(); return () => { if (d.open) d.close(); }; }, []);
  return <dialog ref={ref} className="account-modal" onClose={onClose} aria-label={title}>
    <div className="account-modal-head"><h2>{title}</h2><button type="button" className="account-close" onClick={onClose} aria-label="Kapat"><Icon name="close" size={18} /></button></div>
    {children}
  </dialog>;
}

function Privacy() {
  return <div className="account-privacy">
    <p><b>Veri sorumlusu:</b> RustAPI Cloud (city.rustapi.cloud).</p>
    <p><b>Ne saklanır:</b> e-posta adresiniz, şifrenizin geri çevrilemez özeti (argon2id), hesabınıza kaydettiğiniz projeler (yüklediğiniz katmanlar, çizdiğiniz alanlar, analiz sonuçları) ve açtığınız paylaşım linkleri. Giriş yapmadan kullandığınızda hiçbir şey saklanmaz; veriler tarayıcınızda kalır.</p>
    <p><b>Neden:</b> yalnızca hesabınızı ve projelerinizi size sunmak için. Veriler satılmaz, reklam için kullanılmaz.</p>
    <p><b>Kim görür:</b> projeleriniz yalnız size açıktır. Bir proje için paylaşım linki açarsanız, linki bilen herkes o projeyi salt okunur görebilir. Paylaşımı kapattığınızda link çalışmaz.</p>
    <p><b>Veri kaynakları:</b> Microsoft, WorldPop, OpenStreetMap/Overpass ve Copernicus istekleri sunucumuz üzerinden, Open-Meteo istekleri doğrudan tarayıcınızdan gider. Bu istekler çalışma alanınızın konumunu ya da sınırını içerebilir.</p>
    <p><b>Silme:</b> hesap menüsündeki "Hesabı sil" seçeneği hesabınızı ve tüm projelerinizi hemen siler. Silinen veriler sunucu yedeklerinde en çok 7 gün daha kalır, sonra yedeklerden de kalkar.</p>
  </div>;
}

function AuthForm({ mode, setMode, resetToken, onAuth }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [info, setInfo] = useState(''), [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(''); setInfo(''); setBusy(true);
    try {
      if (mode === 'forgot') {
        const r = await api('POST', '/auth/reset/request', { email });
        setInfo(r?.mailEnabled ? 'Bu adrese kayıtlı bir hesap varsa sıfırlama bağlantısı gönderildi.' : 'Şifre sıfırlama e-postası henüz etkin değil.');
      } else if (mode === 'reset') {
        await api('POST', '/auth/reset', { token: resetToken, password });
        setPassword(''); setMode('login'); setInfo('Şifreniz değişti. Yeni şifrenizle giriş yapın.');
      } else onAuth(await api('POST', mode === 'signup' ? '/auth/signup' : '/auth/login', { email, password }), mode);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  const submitLabel = { login: 'Giriş yap', signup: 'Hesap aç', forgot: 'Bağlantı gönder', reset: 'Şifreyi değiştir' }[mode];
  return <form className="account-form" onSubmit={submit}>
    {mode !== 'reset' && <label>E-posta<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>}
    {mode !== 'forgot' && <label>{mode === 'reset' ? 'Yeni şifre' : 'Şifre'}<input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'login' ? undefined : 10} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></label>}
    {mode === 'signup' && <p className="account-note">Şifre en az 10 karakter olmalı. Hesap açarak aşağıdaki gizlilik notunu kabul etmiş olursunuz.</p>}
    {error && <p className="account-error" role="alert">{error}</p>}
    {info && <p className="account-info" role="status">{info}</p>}
    <button className="btn primary block" disabled={busy}>{busy ? 'Bekleyin…' : submitLabel}</button>
    <div className="account-links">
      {mode !== 'login' && <button type="button" onClick={() => setMode('login')}>Giriş yap</button>}
      {mode !== 'signup' && <button type="button" onClick={() => setMode('signup')}>Hesap aç</button>}
      {mode === 'login' && <button type="button" onClick={() => setMode('forgot')}>Şifremi unuttum</button>}
    </div>
    {mode === 'signup' && <details className="account-privacy-inline"><summary>Gizlilik notu</summary><Privacy /></details>}
  </form>;
}

function SaveForm({ onSave }) {
  const [name, setName] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try { await onSave(name.trim()); } catch (err) { setError(errorText(err)); setBusy(false); }
  }
  return <form className="account-form" onSubmit={submit}>
    <label>Proje adı<input required maxLength={120} autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="ör. Kızılay yoğunluk çalışması" /></label>
    {error && <p className="account-error" role="alert">{error}</p>}
    <button className="btn primary block" disabled={busy || !name.trim()}>{busy ? 'Kaydediliyor…' : 'Hesabıma kaydet'}</button>
  </form>;
}

function ProjectsList({ current, onOpen, onDeleted }) {
  const [list, setList] = useState(null), [error, setError] = useState(''), [info, setInfo] = useState('');
  const load = () => api('GET', '/projects').then(setList).catch(err => setError(errorText(err)));
  useEffect(() => { load(); }, []);
  async function act(fn) { setError(''); setInfo(''); try { await fn(); await load(); } catch (err) { setError(errorText(err)); } }
  const copy = url => navigator.clipboard.writeText(url).then(() => setInfo('Paylaşım linki kopyalandı.'), () => setInfo(url));
  if (!list) return <p className="account-note">{error || 'Yükleniyor…'}</p>;
  return <div className="account-projects">
    {error && <p className="account-error" role="alert">{error}</p>}
    {info && <p className="account-info" role="status">{info}</p>}
    {!list.length && <p className="account-note">Henüz kayıtlı proje yok. Bir çalışma alanı hazırlayıp üst çubuktaki "Save" ile kaydedin.</p>}
    {list.map(p => <div className={'account-project' + (current?.id === p.id ? ' is-current' : '')} key={p.id}>
      <input aria-label="Proje adı" defaultValue={p.name} maxLength={120} onBlur={e => { const name = e.target.value.trim(); if (name && name !== p.name) act(() => api('PUT', '/projects/' + p.id, { name })); }} />
      <small>{new Date(p.updatedAt * 1000).toLocaleString('tr-TR')} · {(p.sizeBytes / 1048576).toFixed(1)} MB{p.shared ? ' · paylaşımda' : ''}</small>
      <div className="account-project-actions">
        <button type="button" onClick={() => act(() => onOpen(p))}>Aç</button>
        {p.shared ? <>
          <button type="button" onClick={() => copy(p.shareUrl)}>Linki kopyala</button>
          <button type="button" onClick={() => act(() => api('DELETE', '/projects/' + p.id + '/share'))}>Paylaşımı kapat</button>
        </> : <button type="button" onClick={() => act(async () => copy((await api('POST', '/projects/' + p.id + '/share')).shareUrl))}>Paylaşım linki aç</button>}
        <button type="button" className="danger" onClick={() => { if (confirm(`"${p.name}" silinsin mi? Bu geri alınamaz.`)) act(async () => { await api('DELETE', '/projects/' + p.id); onDeleted(p.id); }); }}>Sil</button>
      </div>
    </div>)}
  </div>;
}

function DeleteAccount({ onDeleted }) {
  const [password, setPassword] = useState(''), [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setError('');
    try { await api('DELETE', '/me', { password }); onDeleted(); } catch (err) { setError(errorText(err)); }
  }
  return <form className="account-form" onSubmit={submit}>
    <p className="account-note">Hesabınız ve kayıtlı tüm projeleriniz hemen silinir. Bu geri alınamaz.</p>
    <label>Şifreniz<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
    {error && <p className="account-error" role="alert">{error}</p>}
    <button className="btn danger block">Hesabı kalıcı olarak sil</button>
  </form>;
}

// AccountBar renders the account controls in the top bar and owns the account dialogs.
export function AccountBar({ buildSnapshot, restoreProject, setMessage, current, setCurrent, shared, leaveShared }) {
  const [me, setMe] = useState(null), [dialog, setDialog] = useState(null), [resetToken, setResetToken] = useState(''), [pendingSave, setPendingSave] = useState(false), menuRef = useRef(null);
  useEffect(() => {
    api('GET', '/me').then(setMe).catch(() => {});
    const m = location.hash.match(/^#\/(verify|reset)\/([\w-]+)$/);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    if (m[1] === 'reset') { setResetToken(m[2]); setDialog('reset'); return; }
    api('POST', '/auth/verify', { token: m[2] }).then(() => { setMessage('E-posta adresiniz doğrulandı.'); return api('GET', '/me').then(setMe); }).catch(err => setMessage(errorText(err)));
  }, []);
  const close = () => { setDialog(null); setPendingSave(false); };
  const closeMenu = () => { if (menuRef.current) menuRef.current.open = false; };

  function onAuth(data, mode) {
    setMe(data); setDialog(null);
    if (!data.emailVerified) { setPendingSave(false); setMessage(mode === 'signup' ? 'Hesabınız açıldı. Kaydetmek için e-postanıza gelen bağlantıyla adresinizi doğrulayın.' : errorText({ code: 'email_unverified' })); return; }
    setMessage(mode === 'signup' ? 'Hesabınız açıldı.' : 'Giriş yapıldı.');
    if (pendingSave) { setPendingSave(false); setDialog('save'); }
  }

  async function save() {
    if (!me) { setPendingSave(true); setDialog('login'); return; }
    if (!me.emailVerified) { setMessage(errorText({ code: 'email_unverified' })); return; }
    if (!current || shared) { setDialog('save'); return; }
    try { await api('PUT', '/projects/' + current.id, { project: buildSnapshot() }); setMessage(`"${current.name}" hesabınıza kaydedildi.`); }
    catch (err) { setMessage(errorText(err)); }
  }

  async function saveNew(name) {
    const r = await api('POST', '/projects', { name, project: buildSnapshot() });
    setCurrent({ id: r.id, name }); if (shared) leaveShared();
    setDialog(null); setMessage(`"${name}" hesabınıza kaydedildi.`);
  }

  async function openProject(p) {
    const data = await api('GET', '/projects/' + p.id);
    restoreProject(data.project);
    setCurrent({ id: p.id, name: data.name }); if (shared) leaveShared();
    setDialog(null); setMessage(`"${data.name}" açıldı.`);
  }

  async function logout() {
    closeMenu();
    try { await api('POST', '/auth/logout'); } catch { /* the session is gone either way */ }
    clearCsrf(); setMe(null); setCurrent(null); setMessage('Çıkış yapıldı.');
  }

  const titles = { login: 'Giriş yap', signup: 'Hesap aç', forgot: 'Şifremi unuttum', reset: 'Yeni şifre belirle', save: 'Projeyi hesabına kaydet', projects: 'Projelerim', privacy: 'Gizlilik notu', 'delete-account': 'Hesabı sil' };
  const authMode = ['login', 'signup', 'forgot', 'reset'].includes(dialog);
  return <>
    {me && <button className="btn ghost" onClick={() => setDialog('projects')} aria-label="My projects" title="My projects"><Icon name="projects" size={16} /><span>My projects</span></button>}
    <button className="btn primary" onClick={save} title={current && !shared ? `"${current.name}" üzerine kaydeder` : 'Hesabına yeni proje olarak kaydeder'}>{shared ? 'Save a copy' : 'Save'}</button>
    {me ? <details className="account-menu" ref={menuRef}>
      <summary aria-label={"Account: " + me.user.email}><span className="account-avatar" aria-hidden="true">{me.user.email[0]}</span><span className="account-email">{me.user.email}</span></summary>
      <div className="account-menu-list">
        <button type="button" onClick={() => { closeMenu(); setDialog('privacy'); }}>Gizlilik notu</button>
        <button type="button" onClick={() => { closeMenu(); setDialog('delete-account'); }}>Hesabı sil</button>
        <button type="button" onClick={logout}>Çıkış yap</button>
      </div>
    </details> : <button className="btn ghost" onClick={() => setDialog('login')}>Sign in</button>}
    {dialog && <Modal title={titles[dialog]} onClose={close}>
      {authMode && <AuthForm mode={dialog} setMode={setDialog} resetToken={resetToken} onAuth={onAuth} />}
      {dialog === 'save' && <SaveForm onSave={saveNew} />}
      {dialog === 'projects' && <ProjectsList current={current} onOpen={openProject} onDeleted={id => { if (current?.id === id) setCurrent(null); }} />}
      {dialog === 'privacy' && <Privacy />}
      {dialog === 'delete-account' && <DeleteAccount onDeleted={() => { clearCsrf(); setMe(null); setCurrent(null); setDialog(null); setMessage('Hesabınız ve projeleriniz silindi.'); }} />}
    </Modal>}
  </>;
}
