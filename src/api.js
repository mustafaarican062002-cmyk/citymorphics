// Client for the citymorphics-api server (/api/v1). Errors carry the server's error code.
let csrf = '';

export class ApiError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export async function api(method, path, body) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRF-Token'] = csrf;
  const res = await fetch('/api/v1' + path, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || `http_${res.status}`, res.status);
  if (data?.csrf) csrf = data.csrf;
  return data;
}

export const clearCsrf = () => {
  csrf = '';
};

const messages = {
  invalid_credentials: 'Wrong email or password.',
  email_taken: 'An account with this email already exists.',
  weak_password: 'Password must be 10 to 128 characters.',
  invalid_email: 'Enter a valid email address.',
  rate_limited: 'Too many attempts. Try again in a few minutes.',
  email_unverified: 'Verify your email address before saving.',
  invalid_token: 'This link is invalid or has expired.',
  too_large: 'The project is over the 50 MB limit. Remove large layers and try again.',
  project_limit: 'You can save up to 50 projects.',
  storage_limit: 'Your 500 MB of account storage is full.',
  server_full: 'The server is out of space. Try again later.',
  invalid_project: 'Invalid project format.',
  invalid_name: 'Project name must be 1 to 120 characters.',
  not_found: 'Project not found.',
  unauthenticated: 'Your session has ended. Sign in again.',
};

export const errorText = (err) =>
  messages[err?.code] || (err?.code ? `Server error (${err.code}).` : err?.message || 'Unknown error.');
