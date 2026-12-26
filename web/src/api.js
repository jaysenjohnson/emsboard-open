// One small API client. Uses the same token key as the classic app so existing logins carry over.
const KEY = 'emsboard_token';
export const getToken = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
export const setToken = (t) => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch {} };

// "View as": a read-only preview of the site as another person. Kept per browser tab, so closing the tab ends it.
const VA = 'emsboard_view_as';
export const getViewAs = () => { try { return JSON.parse(sessionStorage.getItem(VA) || 'null'); } catch { return null; } };
export const setViewAs = (v) => { try { v ? sessionStorage.setItem(VA, JSON.stringify(v)) : sessionStorage.removeItem(VA); } catch {} };
const RO = { ok: false, msg: 'Preview is read-only. Exit the preview to make changes.' };
const authHeaders = () => ({ ...(getToken() ? { Authorization: 'Bearer ' + getToken() } : {}), ...(getViewAs() ? { 'X-View-As': String(getViewAs().id) } : {}) });

let onAuthLost = () => {};
export const setAuthLostHandler = (fn) => { onAuthLost = fn; };

export async function api(path, { method = 'GET', body } = {}) {
  if (getViewAs() && method !== 'GET') return RO;
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (res.status === 401) {
    // Only sign out if the token itself is rejected, not because one endpoint said no.
    let dead = true;
    try { const chk = await fetch('/api/me', { headers: { Authorization: 'Bearer ' + getToken() } }); dead = chk.status === 401; } catch { dead = false; }
    if (dead) { onAuthLost(); throw new Error('Signed out'); }
    throw new Error('Not allowed');
  }
  let data = null;
  try { data = await res.json(); } catch { throw new Error('Bad response from server'); }
  return data;
}

// For file uploads (multipart). Do not set Content-Type: the browser adds the boundary.
export async function apiForm(path, form, method = 'POST') {
  if (getViewAs()) return RO;
  const res = await fetch(path, { method, headers: authHeaders(), body: form });
  try { return await res.json(); } catch { return { ok: false, msg: 'Bad response from server' }; }
}
