import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { can } from '../lib/perm.js';
import GapPanel from '../components/GapPanel.jsx';
import { summarize, groupShifts, STATUS_LABEL, isWC, startsLater, nowParts } from '../lib/shifts.js';

const ORDER = ['AVAILABLE', 'ENROUTE', 'AT_SCENE', 'TRANSPORT', 'AT_FACILITY', 'LUNCH', 'OUT_OF_SERVICE', 'OFF_DUTY'];
const TONE = { AVAILABLE: 'ok', ENROUTE: 'info', AT_SCENE: 'info', TRANSPORT: 'info', AT_FACILITY: 'info', LUNCH: 'warn', OUT_OF_SERVICE: 'bad', OFF_DUTY: 'muted', INCOMING: 'warn' };

const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const p = (n) => String(n).padStart(2, '0'); return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`; };
const startOf = (rows) => { const m = String(rows[0]?.time || '').match(/(\d{1,2}):?(\d{2})/); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''; };

function UnitCard({ u, rec, manage, onSet, tick }) {
  const [note, setNote] = useState(rec.note || '');
  const [err, setErr] = useState('');
  useEffect(() => setNote(rec.note || ''), [rec.note, rec.status]);
  const status = rec.status || 'AVAILABLE';
  const open = u.needs > 0; // short of its minimum crew: not in service until it is filled
  const later = status === 'AVAILABLE' && u.later;
  const shownTone = later ? 'warn' : TONE[status];
  const set = async (st) => {
    setErr('');
    if (st === 'OUT_OF_SERVICE' && !note.trim() && !rec.note) return setErr('Out of service needs a note first');
    const m = await onSet(u.unit, st, note.trim());
    if (m) setErr(m);
  };
  return (
    <div className={'dcard ' + shownTone}>
      <div className="dtop">
        <div><b className="dunit">{u.unit}</b> <span className="muted">{u.crew.join(', ') || <span className="open">No crew assigned</span>}{u.needs > 0 && u.crew.length > 0 && <span className="open"> · needs {u.needs} more</span>} · {u.time}</span></div>
        <span className={'sbadge ' + (open ? 'warn' : shownTone)}>{open ? 'Open – needs ' + u.needs + ' more' : later ? '⏳ Starts ' + u.start : STATUS_LABEL[status] || status}</span>
      </div>
      {status === 'OUT_OF_SERVICE' && <div className="oos">🔴 Out of service {clock(tick - new Date(rec.updatedAt || tick).getTime())}</div>}
      {open ? <div className="muted">Not in service until {u.needs} more crew {u.needs === 1 ? 'is' : 'are'} on the shift. Fill it from Shifts &amp; Crew or a pick-up request.</div> : manage ? (
        <>
          <div className="dnote"><input className="f sm" placeholder="Add a note…" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
            <button className="ghost" onClick={() => set(status)} disabled={note.trim() === (rec.note || '')}>Save note</button></div>
          <select className="f sel-st" value={status} onChange={(e) => set(e.target.value)} aria-label="Unit status">{ORDER.map((st) => <option key={st} value={st}>{STATUS_LABEL[st]}</option>)}</select>
          <div className="sbtns">{ORDER.map((st) => <button key={st} className={'sbtn' + (status === st ? ' on' : '')} onClick={() => set(st)}>{STATUS_LABEL[st]}</button>)}</div>
          {err && <div className="err">{err}</div>}
        </>
      ) : rec.note ? <div className="muted">📝 {rec.note}</div> : null}
    </div>
  );
}

export default function Dispatch({ user, agency }) {
  const tz = agency?.timezone || 'America/Los_Angeles';
  const manage = can(user, 'dispatch.manage');
  const [d, setD] = useState(null); const [gapOpen, setGapOpen] = useState(false); const [msg, setMsg] = useState(''); const [tick, setTick] = useState(Date.now());
  const load = useCallback(async () => { try { const r = await api('/api/dashboard'); if (r.ok) setD(r); } catch {} }, []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  useEffect(() => { const t = setInterval(() => setTick(Date.now()), 1000); return () => clearInterval(t); }, []);

  const s = useMemo(() => (d ? summarize(d, tz) : null), [d, tz]);
  const units = useMemo(() => {
    if (!s) return [];
    return s.units.map((unit) => {
      const rows = s.today.filter((x) => x.unit === unit);
      return { unit, rows, wc: isWC(rows[0]), time: rows[0]?.time, start: startOf(rows), crew: [...new Set(rows.map((r) => r.crew).filter(Boolean))], later: startsLater(rows, tz), needs: Math.min(...groupShifts(rows).map((g) => g.needs || 0)) };
    }).sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true }));
  }, [s, tz]);

  async function onSet(unit, status, note) {
    const r = await api('/api/unit-status', { method: 'POST', body: { unit, status, note } });
    if (r.ok) { load(); return ''; } return r.msg || 'Update failed';
  }
  async function reset() {
    if (!window.confirm('Reset every unit to Available?')) return;
    const r = await api('/api/unit-status/reset', { method: 'POST' }); setMsg(r.msg || ''); load();
  }
  if (!s) return <div className="muted">Loading…</div>;

  const us = d.unitStatuses || {};
  const now = nowParts(tz).mins;
  const late = units.filter((u) => { const m = u.start.match(/(\d+):(\d+)/); return m && now - (+m[1] * 60 + +m[2]) >= 15 && (us[u.unit] || {}).status === 'OFF_DUTY'; });
  const section = (title, list) => (
    <>
      <div className="crew-h">{title} ({list.length})</div>
      {list.length ? <div className="dgrid">{list.map((u) => <UnitCard key={u.unit} u={u} rec={us[u.unit] || {}} manage={manage} onSet={onSet} tick={tick} />)}</div> : <div className="empty">None on shift</div>}
    </>
  );

  return (
    <>
      <div className="page-head">
        <h1 className="page-title" style={{ margin: 0 }}>Dispatch</h1>
        <span className="muted">{units.length} unit{units.length === 1 ? '' : 's'} today · {s.avail} available · {s.busy} on a call</span>
        <div className="grow" />
        {s.gaps.length > 0 && <button className="ghost gapbtn" onClick={() => setGapOpen(!gapOpen)} aria-expanded={gapOpen} aria-controls="gap-panel">⚠️ {s.gaps.length} crew gap{s.gaps.length === 1 ? '' : 's'} {gapOpen ? '▴' : '▾'}</button>}
        {manage && <button className="ghost" onClick={reset}>↺ Reset all</button>}
      </div>
      {msg && <div className="note">{msg}</div>}
      {gapOpen && s.gaps.length > 0 && <GapPanel gaps={s.gaps} />}
      {manage && late.map((u) => <div className="gap-alert" key={u.unit}>⏰ <b>{u.unit}</b> — Shift started {u.time}, still OFF DUTY</div>)}
      {section('🚑 Ambulances', units.filter((u) => !u.wc))}
      {section('♿ Wheelchair', units.filter((u) => u.wc))}
      {!manage && <p className="muted">You can see unit status, but only dispatchers and supervisors can change it.</p>}
    </>
  );
}
