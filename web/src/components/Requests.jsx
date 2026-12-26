import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { prettyDate } from '../lib/shifts.js';
import DateInput from './DateInput.jsx';

const LABEL = { TRADE: 'Shift trade', TIME_OFF: 'Time off', PICKUP: 'Shift pick-up' };
const STATUS = { PENDING_PEER: 'Waiting for coworker', PENDING: 'Waiting for supervisor', APPROVED: 'Approved', DENIED: 'Denied', CANCELLED: 'Cancelled' };
const TONE = { PENDING_PEER: 'incoming', PENDING: 'incoming', APPROVED: 'on', DENIED: 'CLOSED', CANCELLED: '' };
const sh = (s) => (s ? `${s.unit} · ${prettyDate(s.date)} · ${s.time}` : '—');

function Summary({ r }) {
  return (
    <div className="req-sum">
      <b>{LABEL[r.type]}</b> <span className="muted">· {r.requesterName}{r.type === 'TRADE' ? ' ⇄ ' + r.peerName : ''}</span>
      {r.type === 'TRADE' && <div className="muted">Gives {sh(r.shift)}<br />Takes {sh(r.peerShift)}</div>}
      {r.type === 'PICKUP' && <div className="muted">Wants {sh(r.shift)}</div>}
      {r.type === 'TIME_OFF' && <div className="muted">{prettyDate(r.startDate)}{r.endDate !== r.startDate ? ' → ' + prettyDate(r.endDate) : ''}</div>}
      {r.reason && <div className="muted">“{r.reason}”</div>}
      {r.decisionNote && <div className="muted">Note: {r.decisionNote}</div>}
    </div>
  );
}

// Removes the request record only. It does not undo an approved shift change.
export async function deleteRequest(id) {
  const r = await api('/api/shift-requests/' + id, { method: 'DELETE' });
  window.dispatchEvent(new Event('requests-changed'));
  return r;
}
export const confirmDelete = (r) => window.confirm(r && ['APPROVED'].includes(r.status)
  ? 'Delete this request from the list? The shift change that was approved stays as it is.' : 'Delete this request? This cannot be undone.');

export function Card({ r, children }) {
  return (
    <div className="req">
      <Summary r={r} />
      <div className="req-side"><span className={'pill ' + (TONE[r.status] || '')}>{STATUS[r.status] || r.status}</span>{children}</div>
    </div>
  );
}

export function NewRequest({ onDone, pre = {} }) {
  const [type, setType] = useState(pre.type || 'TIME_OFF');
  const [pool, setPool] = useState({ mine: [], open: [], others: [] });
  const [shiftId, setShiftId] = useState(pre.shiftId ? String(pre.shiftId) : ''); const [peerShiftId, setPeer] = useState(pre.peerShiftId ? String(pre.peerShiftId) : '');
  const [startDate, setStart] = useState(pre.startDate || ''); const [endDate, setEnd] = useState(''); const [reason, setReason] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/shift-requests/shifts').then((d) => d.ok && setPool(d)).catch(() => {}); }, []);
  const opt = (s) => <option key={s.id} value={s.id}>{sh(s)}{s.crew ? ' · ' + s.crew : ''}{s.needs ? ' · needs ' + s.needs + ' more' : ''}</option>;
  async function send() {
    setErr(''); setBusy(true);
    try {
      const body = { type, reason, ...(type === 'TRADE' ? { shiftId, peerShiftId } : type === 'PICKUP' ? { shiftId } : { startDate, endDate: endDate || startDate }) };
      const r = await api('/api/shift-requests', { method: 'POST', body });
      if (r.ok) onDone(r.msg); else setErr(r.msg || 'Could not send');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <div className="form-grid one">
      <label>What do you need?
        <select className="f" value={type} onChange={(e) => { setType(e.target.value); setErr(''); }}>
          <option value="TIME_OFF">Time off</option><option value="TRADE">Trade a shift</option><option value="PICKUP">Pick up an open shift</option>
        </select>
      </label>
      {type === 'TRADE' && <>
        <label>Your shift to give away<select className="f" value={shiftId} onChange={(e) => setShiftId(e.target.value)}><option value="">Choose…</option>{pool.mine.map(opt)}</select></label>
        <label>Coworker's shift you will take<select className="f" value={peerShiftId} onChange={(e) => setPeer(e.target.value)}><option value="">Choose…</option>{pool.others.map(opt)}</select></label>
      </>}
      {type === 'PICKUP' && <label>Open shift<select className="f" value={shiftId} onChange={(e) => setShiftId(e.target.value)}><option value="">{pool.open.length ? 'Choose…' : 'No open shifts right now'}</option>{pool.open.map(opt)}</select></label>}
      {type === 'TIME_OFF' && <div className="form-grid"><label>First day<DateInput className="f" value={startDate} onChange={(e) => setStart(e.target.value)} /></label><label>Last day<DateInput className="f" value={endDate} onChange={(e) => setEnd(e.target.value)} /></label></div>}
      <label>Reason (optional)<input className="f" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></label>
      {err && <div className="err">{err}</div>}
      <div><button className="btn sm" onClick={send} disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button></div>
    </div>
  );
}

export function History() {
  const [q, setQ] = useState({ from: '', to: '', q: '', status: '' }); const [rows, setRows] = useState(null); const [trunc, setTrunc] = useState(false);
  const run = useCallback(async () => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v));
    const d = await api('/api/shift-requests/history?' + p); if (d.ok) { setRows(d.items || []); setTrunc(!!d.truncated); }
  }, [q]);
  useEffect(() => { run(); }, []); // eslint-disable-line
  async function removeOne(r) { if (!confirmDelete(r)) return; await deleteRequest(r.id); run(); }
  async function removeAll() {
    if (!window.confirm(`Delete all ${rows.length} requests shown? This only removes the records. Approved shift changes stay as they are. This cannot be undone.`)) return;
    for (let i = 0; i < rows.length; i += 10) await Promise.all(rows.slice(i, i + 10).map((r) => deleteRequest(r.id)));
    run();
  }
  return (
    <>
      <div className="form-grid">
        <label>From<DateInput className="f" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} /></label>
        <label>To<DateInput className="f" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} /></label>
        <label>Name<input className="f" value={q.q} onChange={(e) => setQ({ ...q, q: e.target.value })} /></label>
        <label>Status<select className="f" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value })}><option value="">Any</option><option>APPROVED</option><option>DENIED</option><option>CANCELLED</option></select></label>
        <label>&nbsp;<button className="btn sm" onClick={run}>Search</button></label>
      </div>
      {rows && rows.length > 1 && <div className="hist-bulk"><button className="ghost danger" onClick={removeAll}>Delete all {rows.length} shown</button></div>}
      {rows === null ? <div className="muted">Loading…</div> : rows.length ? rows.map((r) => (
        <Card key={r.id} r={r}><button className="ghost danger" onClick={() => removeOne(r)}>Delete</button></Card>
      )) : <div className="empty">Nothing found</div>}
      {trunc && <div className="muted">Showing the first 200. Narrow the dates to see more.</div>}
    </>
  );
}
