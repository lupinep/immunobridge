// Small fetch wrapper: adds the session token, normalises errors and tells the
// app when the backend cannot be reached (so it can switch to offline mode).

const SESSION_KEY = 'immunobridge.session';

let session = null;
const unauthorizedListeners = new Set();

export class ApiError extends Error {
  constructor(message, { status = 0, offline = false } = {}) {
    super(message);
    this.status = status;
    this.offline = offline;
  }
}

export function loadSession() {
  try {
    session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    session = null;
  }
  return session;
}

export function saveSession(next) {
  session = next;
  try {
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else localStorage.removeItem(SESSION_KEY);
  } catch { /* private mode: session lasts for this tab only */ }
}

export function onUnauthorized(listener) {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function messageFrom(data, status) {
  const detail = data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) {
    const field = String(detail[0].loc?.at(-1) || '').replace(/_/g, ' ');
    const msg = detail[0].msg.replace(/^Value error, /, '').replace(/^String should have/, 'should have');
    return field && !/^[A-Z]/.test(msg) ? `${field[0].toUpperCase()}${field.slice(1)} ${msg}.` : msg;
  }
  if (detail?.error) return detail.error;
  return `Something went wrong (${status}).`;
}

/**
 * api('/translate', { method: 'POST', json: {...} })
 * api('/phrases/1/upload-audio', { method: 'POST', form: formData })
 */
export async function api(path, { method = 'GET', json, form, signal } = {}) {
  const headers = {};
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }

  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body, signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('No connection to the server.', { offline: true });
  }

  const data = await res.json().catch(() => null);

  if (res.status === 401 && session?.token && path !== '/auth/login') {
    unauthorizedListeners.forEach((fn) => fn());
  }
  if (!res.ok) {
    // The dev proxy answers 500 with an HTML page when the backend is down.
    const unreachable = data === null && res.status >= 500;
    throw new ApiError(unreachable ? 'No connection to the server.' : messageFrom(data, res.status), {
      status: res.status,
      offline: unreachable,
    });
  }
  return data;
}
