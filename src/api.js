// Client for the citymorphics-api server (/api/v1). Errors carry the server's error code.
let csrf = '';

export class ApiError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

export async function api(method, path, body) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRF-Token'] = csrf;
  const res = await fetch('/api/v1' + path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || `http_${res.status}`, res.status);
  if (data?.csrf) csrf = data.csrf;
  return data;
}

export const clearCsrf = () => { csrf = ''; };

const messages = {
  invalid_credentials: 'E-posta veya şifre hatalı.',
  email_taken: 'Bu e-posta ile zaten bir hesap var.',
  weak_password: 'Şifre 10 ile 128 karakter arasında olmalı.',
  invalid_email: 'Geçerli bir e-posta adresi girin.',
  rate_limited: 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar deneyin.',
  email_unverified: 'Kaydetmeden önce e-posta adresinizi doğrulayın.',
  invalid_token: 'Bağlantı geçersiz ya da süresi dolmuş.',
  too_large: 'Proje 50 MB sınırını aşıyor. Büyük katmanları kaldırıp tekrar deneyin.',
  project_limit: 'En fazla 50 proje kaydedebilirsiniz.',
  storage_limit: 'Hesabınızın 500 MB depolama alanı doldu.',
  server_full: 'Sunucuda yer kalmadı. Lütfen daha sonra tekrar deneyin.',
  invalid_project: 'Proje biçimi geçersiz.',
  invalid_name: 'Proje adı 1 ile 120 karakter arasında olmalı.',
  not_found: 'Proje bulunamadı.',
  unauthenticated: 'Oturumunuz kapanmış. Tekrar giriş yapın.',
};

export const errorText = err => messages[err?.code] || (err?.code ? `Sunucu hatası (${err.code}).` : err?.message || 'Bilinmeyen hata.');
