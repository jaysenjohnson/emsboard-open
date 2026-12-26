// Shift helpers. A shift row is one crew member; a "unit" groups rows with the same date, unit, time and type.
// Text for a unit that still needs crew
export const needsText = (g) => (g.members && g.members.length ? 'OPEN – needs ' + g.needs + ' more' : 'OPEN – needs crew');
export const isWC = (s) => s.type === 'WHEELCHAIR' || String(s.type).toLowerCase() === 'wheelchair' ||
  String(s.unit || '').toUpperCase().includes('WHEELCHAIR') || /\bWC\b/.test(String(s.unit || '').toUpperCase());

export function groupShifts(list) {
  const map = new Map();
  for (const s of list || []) {
    const k = [s.date || '', s.unit || '', s.time || '', s.type || ''].join('|');
    if (!map.has(k)) map.set(k, { key: k, unit: s.unit, time: s.time, type: s.type, date: s.date || '', ids: [], members: [], draft: false });
    const g = map.get(k); if (s.draft) g.draft = true; g.ids.push(s.id); g.needs = Math.max(g.needs || 0, s.needs || 0); if ((s.crew || '').trim()) g.members.push(s); else g.open = true;
  }
  return [...map.values()].sort((a, b) => String(a.unit).localeCompare(String(b.unit), undefined, { numeric: true }));
}

const parseRange = (t) => {
  const m = String(t || '').match(/(\d{1,2}):?(\d{2})\s*-\s*(\d{1,2}):?(\d{2})/);
  if (!m) return null;
  return { s: +m[1] * 60 + +m[2], e: +m[3] * 60 + +m[4] };
};

export function nowParts(tz) {
  const n = new Date();
  const date = n.toLocaleDateString('en-CA', { timeZone: tz });
  const hm = n.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).split(':');
  return { date, mins: (+hm[0] % 24) * 60 + +hm[1], yesterday: new Date(n.getTime() - 864e5).toLocaleDateString('en-CA', { timeZone: tz }) };
}

// Overnight shift that started yesterday and is still running this morning
export function carriesOver(s, tz) {
  const r = parseRange(s.time); if (!r || r.e > r.s) return false;
  const n = nowParts(tz);
  return s.date === n.yesterday && n.mins < r.e;
}

export const isNight = (time) => { const r = parseRange(time); if (!r) return false; const h = Math.floor(r.s / 60); return h >= 18 || h < 6; };

export function startsLater(shiftRows, tz) {
  const n = nowParts(tz);
  const starts = shiftRows.map((s) => parseRange(s.time)).filter(Boolean).map((r) => r.s);
  return starts.length > 0 && Math.min(...starts) > n.mins;
}

export function shiftPhase(g, tz) {
  const r = parseRange(g.time); if (!r || !g.date) return '';
  const day = (x) => { const p = String(x).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000; };
  const n = nowParts(tz); const e = r.e <= r.s ? r.e + 1440 : r.e;
  const now = day(n.date) * 1440 + n.mins, st = day(g.date) * 1440 + r.s, en = day(g.date) * 1440 + e;
  if (now >= st && now < en) return 'on';
  if (now < st && day(g.date) === day(n.date)) return 'incoming';
  return '';
}

export const STATUS_LABEL = { AVAILABLE: 'Available', ENROUTE: 'Enroute', AT_SCENE: 'At scene', TRANSPORT: 'Transport', AT_FACILITY: 'At facility', LUNCH: 'Lunch', OUT_OF_SERVICE: 'Out of service', OFF_DUTY: 'Off duty', INCOMING: 'Incoming' };

// Everything the dashboard needs, computed once from the /api/dashboard payload.
export function summarize(d, tz) {
  const n = nowParts(tz);
  const today = (d.shifts || []).filter((s) => s.date === n.date || carriesOver(s, tz));
  const groups = groupShifts(today);
  const amb = groups.filter((g) => !isWC(g)), wc = groups.filter(isWC);
  const us = d.unitStatuses || {};
  const units = [...new Set(today.map((s) => s.unit).filter(Boolean))];
  const counts = {};
  // A unit short of its minimum crew is OPEN: it is not available and not counted as in service.
  const understaffed = units.filter((u) => { const gs = groups.filter((g) => g.unit === u); return gs.length && gs.every((g) => g.needs > 0); });
  for (const u of units) {
    if (understaffed.includes(u)) { counts.OPEN = (counts.OPEN || 0) + 1; continue; }
    let st = (us[u] || {}).status || 'AVAILABLE';
    if (st === 'AVAILABLE' && startsLater(today.filter((s) => s.unit === u), tz)) st = 'INCOMING';
    counts[st] = (counts[st] || 0) + 1;
  }
  const gaps = groups.filter((g) => g.needs > 0);
  const busy = (counts.ENROUTE || 0) + (counts.AT_SCENE || 0) + (counts.TRANSPORT || 0) + (counts.AT_FACILITY || 0);
  return { today, groups, amb, wc, units, understaffed, counts, gaps, busy, avail: counts.AVAILABLE || 0, incoming: counts.INCOMING || 0, date: n.date };
}

// "0600-1800", "06:00 - 18:00", "6:00-18:00" -> { start:'06:00', end:'18:00' }
export function splitTime(t) {
  const m = String(t || '').match(/(\d{1,2}):?(\d{2})\s*-\s*(\d{1,2}):?(\d{2})/);
  if (!m) return { start: '07:00', end: '19:00' };
  const p = (h, mi) => String(h).padStart(2, '0') + ':' + mi;
  return { start: p(m[1], m[2]), end: p(m[3], m[4]) };
}
export const joinTime = (a, b) => `${a} - ${b}`;
export const addDays = (ymd, n) => { const p = ymd.split('-'); const d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return d.toISOString().slice(0, 10); };
export const prettyDate = (ymd) => { const p = String(ymd).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); };
