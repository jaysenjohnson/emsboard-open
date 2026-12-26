import { copyText } from '../lib/copy.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getToken } from '../api.js';
import { can } from '../lib/perm.js';
import { groupShifts, isWC, nowParts, prettyDate } from '../lib/shifts.js';
import Modal from '../components/Modal.jsx';
import DateInput from '../components/DateInput.jsx';

const TYPES = ['GENERAL', 'TRAINING', 'MEETING', 'MAINTENANCE', 'ALERT'];
const TLABEL = { GENERAL: 'General', TRAINING: 'Training', MEETING: 'Meeting', MAINTENANCE: 'Maintenance', ALERT: 'Alert' };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

function EventModal({ ev, date, onClose, onSaved }) {
  const [f, setF] = useState({ title: ev?.title || '', date: ev?.date || date, time: ev?.time || '09:00', type: ev?.type || 'GENERAL', notes: ev?.notes || '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() {
    if (!f.title.trim() || !f.date) return setErr('Title and date are required');
    setBusy(true);
    const r = ev ? await api('/api/events/' + ev.id, { method: 'PUT', body: f }) : await api('/api/events', { method: 'POST', body: f });
    if (r.ok) onSaved(); else { setErr(r.msg || 'Could not save'); setBusy(false); }
  }
  return (
    <Modal title={ev ? 'Edit event' : 'Add event'} onClose={onClose}>
      <label>Title<input className="f" value={f.title} maxLength={120} onChange={set('title')} placeholder="e.g. CPR training" autoFocus /></label>
      <div className="form-grid">
        <label>Date<DateInput className="f" value={f.date} onChange={set('date')} /></label>
        <label>Time<input className="f" type="time" value={f.time} onChange={set('time')} /></label>
        <label>Type<select className="f" value={f.type} onChange={set('type')}>{TYPES.map((t) => <option key={t} value={t}>{TLABEL[t]}</option>)}</select></label>
      </div>
      <label>Notes / location<textarea className="f area" rows={3} maxLength={500} value={f.notes} onChange={set('notes')} /></label>
      {err && <div className="err">{err}</div>}
      <div className="modal-f"><button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={save} disabled={busy}>{busy ? 'Saving…' : ev ? 'Save changes' : 'Add event'}</button></div>
    </Modal>
  );
}

export default function Calendar({ user, agency }) {
  const tz = agency?.timezone || 'America/Los_Angeles';
  const today = nowParts(tz).date;
  const [cur, setCur] = useState(() => { const [y, m] = today.split('-'); return { y: +y, m: +m - 1 }; });
  const [sel, setSel] = useState(today); const [mineOnly, setMine] = useState(false);
  const [d, setD] = useState(null); const [modal, setModal] = useState(null); const [msg, setMsg] = useState('');
  const manage = can(user, 'events.manage');
  const load = useCallback(async () => { try { const r = await api('/api/dashboard'); if (r.ok) setD(r); } catch {} }, []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const shifts = useMemo(() => (d?.shifts || []).filter((s) => !mineOnly || s.userId === user.id), [d, mineOnly, user.id]);
  const byDay = useMemo(() => {
    const m = {};
    const add = (k, kind, v) => { (m[k] ||= { events: [], shifts: [] })[kind].push(v); };
    (d?.events || []).forEach((e) => add(e.date, 'events', e));
    for (const [k, list] of Object.entries(shifts.reduce((a, s) => ((a[s.date] ||= []).push(s), a), {}))) groupShifts(list).forEach((g) => add(k, 'shifts', g));
    return m;
  }, [d, shifts]);

  const first = new Date(cur.y, cur.m, 1), days = new Date(cur.y, cur.m + 1, 0).getDate();
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const label = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const nav = (n) => { const x = new Date(cur.y, cur.m + n, 1); setCur({ y: x.getFullYear(), m: x.getMonth() }); };
  const goToday = () => { const [y, m] = today.split('-'); setCur({ y: +y, m: +m - 1 }); setSel(today); };
  const day = byDay[sel] || { events: [], shifts: [] };
  const upcoming = (d?.events || []).filter((e) => e.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 8);

  async function del(e) { if (!window.confirm(`Delete “${e.title}”?`)) return; const r = await api('/api/events/' + e.id, { method: 'DELETE' }); if (!r.ok) setMsg(r.msg || 'Could not delete'); load(); }
  const myLink = () => `${location.origin}/api/calendar.ics?me=1&token=${encodeURIComponent(getToken())}`;
  async function copy() { try { if (!(await copyText(myLink()))) throw new Error('x'); setMsg('Link copied. In Google, Apple or Outlook Calendar choose “Add by URL” and paste it.'); } catch { window.prompt('Copy this link:', myLink()); } }
  async function download(me) {
    const res = await fetch('/api/calendar.ics' + (me ? '?me=1' : ''), { headers: { Authorization: 'Bearer ' + getToken() } });
    const b = await res.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = me ? 'my-shifts.ics' : 'calendar.ics'; a.click(); URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <div className="page-head">
        <h1 className="page-title" style={{ margin: 0 }}>Calendar</h1>
        <div className="grow" />
        <button className={'chip' + (!mineOnly ? ' on' : '')} onClick={() => setMine(false)}>All shifts</button>
        <button className={'chip' + (mineOnly ? ' on' : '')} onClick={() => setMine(true)}>My shifts only</button>
        {manage && <button className="btn sm" onClick={() => setModal({ ev: null })}>+ Add event</button>}
      </div>
      <section className="card sub-bar">
        <b>My calendar</b><span className="muted grow">Subscribe in Google, Apple or Outlook calendar and your shifts appear automatically.</span>
        <button className="ghost" onClick={copy}>🔗 Copy my link</button><button className="ghost" onClick={() => download(true)}>⬇ My shifts (.ics)</button><button className="ghost" onClick={() => download(false)}>⬇ Full calendar (.ics)</button>
      </section>
      {msg && <div className="note">{msg}</div>}

      <section className="card" style={{ marginTop: 'var(--gap)' }}>
        <div className="cal-nav"><button className="ghost" onClick={() => nav(-1)}>← Prev</button><h2 style={{ margin: 0 }}>{label}</h2><button className="ghost" onClick={() => nav(1)}>Next →</button><button className="ghost" onClick={goToday}>Today</button></div>
        <div className="cal-grid cal-dow">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((x) => <div key={x}>{x}</div>)}</div>
        <div className="cal-grid">
          {cells.map((n, i) => {
            if (!n) return <div key={'b' + i} className="cal-cell blank" />;
            const k = ymd(cur.y, cur.m, n), x = byDay[k] || { events: [], shifts: [] };
            return (
              <button key={k} className={'cal-cell' + (k === today ? ' today' : '') + (k === sel ? ' sel' : '')} onClick={() => setSel(k)}>
                <span className="dn">{n}</span>
                {x.events.slice(0, 2).map((e) => <span key={e.id} className={'cev ' + e.type}>{e.title}</span>)}
                {x.events.length > 2 && <span className="muted small">+{x.events.length - 2} more</span>}
                {x.shifts.length > 0 && <span className="cev SHIFT">{x.shifts.length} shift{x.shifts.length > 1 ? 's' : ''}</span>}
              </button>
            );
          })}
        </div>
        <div className="legend muted"><span className="dot TRAINING" /> Training <span className="dot SHIFT" /> Shift <span className="dot MEETING" /> Meeting <span className="dot MAINTENANCE" /> Maintenance <span className="dot ALERT" /> Alert <span className="dot GENERAL" /> General</div>
      </section>

      <div className="dash" style={{ marginTop: 'var(--gap)' }}>
        <section className="card">
          <h2>{prettyDate(sel)} <span className="n">{sel}</span></h2>
          {day.events.map((e) => (
            <div className="ev" key={e.id}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}><span className={'dot ' + e.type} /><b>{e.title}</b><span className="muted">{e.time} · {TLABEL[e.type] || e.type}</span><span className="grow" />
                {manage && e.source !== 'google' && e.source !== 'microsoft' && <><button className="ghost" onClick={() => setModal({ ev: e })}>Edit</button><button className="ghost danger" onClick={() => del(e)}>Delete</button></>}</div>
              {e.notes && <div className="muted">{e.notes}</div>}
            </div>
          ))}
          {day.shifts.map((g) => <div className="ev" key={g.key}><span className="dot SHIFT" /> <b>{g.unit}</b> <span className="muted">{g.time} · {isWC(g) ? 'Wheelchair' : 'Ambulance'} · {g.members.map((m) => m.crew).join(', ') || 'OPEN – needs crew'}</span></div>)}
          {!day.events.length && !day.shifts.length && <div className="empty">Nothing on this day.</div>}
          {manage && <button className="ghost" onClick={() => setModal({ ev: null, date: sel })}>+ Add event on this day</button>}
        </section>
        <section className="card">
          <h2>Upcoming</h2>
          {upcoming.length ? upcoming.map((e) => <div className="ev" key={e.id}><b>{e.title}</b><br /><small>{prettyDate(e.date)} · {e.time} · {TLABEL[e.type] || e.type}</small></div>) : <div className="empty">No upcoming events</div>}
        </section>
      </div>
      {modal && <EventModal ev={modal.ev} date={modal.date || sel} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
    </>
  );
}
