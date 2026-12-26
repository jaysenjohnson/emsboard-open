import { api, setViewAs } from '../api.js';

// Start a read-only preview as another person. The page reloads so every screen loads as they see it.
export async function startViewAs(person) {
  const r = await api('/api/view-as', { method: 'POST', body: { userId: person.id } });
  if (!r.ok) return r.msg || 'Could not start the preview';
  setViewAs(r.user); window.location.assign('/'); return '';
}
export function endViewAs() { setViewAs(null); window.location.assign('/'); }
