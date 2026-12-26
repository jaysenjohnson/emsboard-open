import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import DateInput from './DateInput.jsx';
import { groupShifts, isWC, addDays, prettyDate } from '../lib/shifts.js';

const keyOf = (g) => [g.unit || '', g.time || '', g.type || ''].join('|');

// Copies one day's units, times and types onto another day as draft shifts with no crew.
export default function CopyDayDialog({ shifts, defaultTo, onClose, onDone }) {
  const [to, setTo] = useState(defaultTo);
  const [from, setFrom] = useState(addDays(defaultTo, -1));
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const source = useMemo(() => groupShifts((shifts || []).filter((s) => s.date === from)), [shifts, from]);
  const onTarget = useMemo(() => new Set(groupShifts((shifts || []).filter((s) => s.date === to)).map(keyOf)), [shifts, to]);
  const free = source.filter((g) => !onTarget.has(keyOf(g)));
  useEffect(() => { setPicked(new Set(free.map(keyOf))); }, [from, to, shifts]); // eslint-disable-line

  const toggle = (k) => setPicked((p) => { const n = new Set(p); n.has(k) ? n.delete(k) : n.add(k); return n; });
  async function go() {
    setErr('');
    if (!from || !to) return setErr('Pick both days');
    if (from === to) return setErr('Pick two different days');
    setBusy(true);
    try {
      const r = await api('/api/shifts/copy-day', { method: 'POST', body: { from, to, keys: [...picked] } });
      if (!r.ok) { setErr(r.msg || 'Could not copy'); setBusy(false); return; }
      onDone(r.msg, to);
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <Modal title="Copy a day" onClose={onClose}>
      <div className="form-grid">
        <label>Copy from<DateInput className="f" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>Copy to<DateInput className="f" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <p className="hint" style={{ margin: '10px 0' }}>Units, times and types are copied with no crew. They are saved as drafts that only supervisors can see, so nobody is notified until you publish the day.</p>
      <div className="crew-h">Shifts on {from ? prettyDate(from) : '…'} <span className="muted">({source.length})</span>
        {free.length > 0 && <span style={{ float: 'right' }}>
          <button type="button" className="linkish" onClick={() => setPicked(new Set(free.map(keyOf)))}>All</button> · <button type="button" className="linkish" onClick={() => setPicked(new Set())}>None</button>
        </span>}
      </div>
      <div className="copy-list">
        {!source.length && <div className="muted" style={{ padding: 10 }}>There are no shifts on that day.</div>}
        {source.map((g) => {
          const k = keyOf(g), there = onTarget.has(k);
          return (
            <label key={k} className={'copy-row' + (there ? ' off' : '')}>
              <input type="checkbox" disabled={there} checked={!there && picked.has(k)} onChange={() => toggle(k)} />
              <b>{g.unit}</b><span>{g.time}</span><span className="muted">{isWC(g) ? 'Wheelchair' : 'Ambulance'}</span>
              {there && <span className="muted grow" style={{ textAlign: 'right' }}>already there</span>}
            </label>
          );
        })}
      </div>
      {err && <div className="err">{err}</div>}
      <div className="modal-f"><button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={go} disabled={busy || !picked.size}>{busy ? 'Copying…' : `Copy ${picked.size} shift${picked.size === 1 ? '' : 's'} as drafts`}</button></div>
    </Modal>
  );
}
