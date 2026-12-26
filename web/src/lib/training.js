import { BOOKS } from './ftoSkills.js';
import { getToken } from '../api.js';

export const STATUS = ['Not Started', 'Observed', 'Assist', 'Independent', 'Competent', 'Remediation', 'N/A'];
export const PROGRAMS = { emt: 'EMT', paramedic: 'Paramedic' };
export const stClass = (s) => 'st-' + String(s || 'Not Started').replace(/[^A-Za-z]/g, '');
export const ikey = (p, g, i) => p + '-' + g + '-' + i;
export const localDate = (d = new Date()) => d.toLocaleDateString('en-CA');
export const fmtDate = (ymd) => { if (!ymd) return ''; const p = String(ymd).slice(0, 10).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
export const fmtStamp = (iso) => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
export const daysUntil = (ymd) => { if (!ymd) return null; const p = String(ymd).slice(0, 10).split('-'); const t = new Date(+p[0], +p[1] - 1, +p[2]); const n = new Date(); n.setHours(0, 0, 0, 0); return Math.round((t - n) / 86400000); };
export const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

// One record per program: the most recently updated.
export function latestByType(recs) {
  const m = {};
  recs.forEach((r) => { if (!m[r.type] || String(r.updatedAt || '') > String(m[r.type].updatedAt || '')) m[r.type] = r; });
  return Object.values(m);
}

// Counts for one phase of a book. N/A skills are left out of the total.
export function phaseStats(book, data, phase) {
  let total = 0, done = 0, started = 0, rem = 0;
  BOOKS[book].SKILLS.forEach((g, gi) => g.items.forEach((_, si) => {
    const st = (data[ikey(phase, gi, si)] || {}).status || 'Not Started';
    if (st === 'N/A') return;
    total++; if (st === 'Competent') done++; if (st !== 'Not Started') started++; if (st === 'Remediation') rem++;
  }));
  return { total, done, started, rem, pct: total ? Math.round((done / total) * 100) : 0 };
}
export function bookStats(book, data) {
  const out = { total: 0, done: 0, started: 0, rem: 0 };
  BOOKS[book].PHASES.forEach((_, p) => { const s = phaseStats(book, data, p); out.total += s.total; out.done += s.done; out.started += s.started; out.rem += s.rem; });
  out.pct = out.total ? Math.round((out.done / out.total) * 100) : 0; return out;
}

// Where a phase stands, from its sign-offs and due date.
export function phaseState(row, stats) {
  if (row && row.supSignedAt) return { key: 'signed', label: 'Signed off', tone: 'ok' };
  if (row && row.ftoSignedAt) return { key: 'await', label: 'Waiting for supervisor', tone: 'info' };
  const late = row && row.dueDate && daysUntil(row.dueDate) < 0;
  if (late) return { key: 'late', label: 'Overdue', tone: 'bad' };
  if (stats && stats.started) return { key: 'prog', label: 'In progress', tone: 'info' };
  return { key: 'new', label: 'Not started', tone: '' };
}

// warnDays comes from Settings → Training.
export function certState(expires, warnDays) {
  const d = daysUntil(expires);
  if (d === null) return { key: 'none', label: 'No expiry', tone: '', days: null };
  if (d < 0) return { key: 'expired', label: 'Expired ' + Math.abs(d) + (Math.abs(d) === 1 ? ' day ago' : ' days ago'), tone: 'bad', days: d };
  if (d <= warnDays) return { key: 'soon', label: d === 0 ? 'Expires today' : 'Expires in ' + d + (d === 1 ? ' day' : ' days'), tone: 'warn', days: d };
  return { key: 'ok', label: 'Valid', tone: 'ok', days: d };
}

// Attached files need the sign-in header, so fetch them and open the result.
export async function openFile(id) {
  const r = await fetch('/api/training/files/' + id, { headers: { Authorization: 'Bearer ' + getToken() } });
  if (!r.ok) throw new Error('Could not open the file');
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
