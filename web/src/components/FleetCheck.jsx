import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';

const SECTIONS = [['VEHICLE', 'Vehicle'], ['EQUIPMENT', 'Equipment'], ['SUPPLY', 'Supplies']];
const GOOD = ['Good', 'Stocked', 'N/A'];

// The daily check any crew member does at the start of a shift: vehicle, equipment and supplies. Everything starts as fine; tap only what is not.
export default function FleetCheck({ unit, onClose, onDone }) {
  const [data, setData] = useState(null); const [ans, setAns] = useState({}); const [odo, setOdo] = useState(unit.odometer ?? ''); const [fuel, setFuel] = useState(unit.fuel ?? '');
  const [notes, setNotes] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/fleet-checks/items?type=' + encodeURIComponent(unit.type || '')).then((r) => { if (!r.ok) return setErr(r.msg || 'Could not load the checklist'); setData(r); const a = {}; r.items.forEach((i) => { a[i.id] = r.options[i.section][0]; }); setAns(a); }); }, []);
  const items = data ? data.items.filter((i) => i.active !== false) : [];
  const bad = useMemo(() => items.filter((i) => !GOOD.includes(ans[i.id])), [items, ans]);
  async function submit() {
    setBusy(true); setErr('');
    const r = await api('/api/fleet-checks', { method: 'POST', body: { unit: unit.unitNumber, odometer: odo, fuel, notes, results: items.map((i) => ({ section: i.section, item: i.name, status: ans[i.id] })) } });
    setBusy(false);
    if (r.ok) onDone(r.problems); else setErr(r.msg || 'Could not save');
  }
  return (
    <Modal title={'Daily check: ' + unit.unitNumber} onClose={onClose} wide>
      {!data ? <div className="muted">{err || 'Loading…'}</div> : (
        <>
          <p className="muted small" style={{ margin: 0 }}>Everything starts as fine. Tap only what is low, out or needs attention.</p>
          <div className="form-grid">
            <label>Odometer<input className="f" type="number" inputMode="numeric" value={odo} onChange={(e) => setOdo(e.target.value)} /></label>
            <label>Fuel %<input className="f" type="number" inputMode="numeric" min="0" max="100" value={fuel} onChange={(e) => setFuel(e.target.value)} /></label>
          </div>
          {SECTIONS.map(([sec, label]) => {
            const list = items.filter((i) => i.section === sec); if (!list.length) return null;
            return (
              <div className="fc-sec" key={sec}>
                <div className="fc-h">{label}</div>
                {list.map((i) => (
                  <div className={'fc-row' + (GOOD.includes(ans[i.id]) ? '' : ' bad')} key={i.id}>
                    <span className="fc-n">{i.name}</span>
                    <div className="fc-opts" role="group" aria-label={i.name}>
                      {data.options[sec].map((o) => <button key={o} type="button" aria-pressed={ans[i.id] === o} className={ans[i.id] === o ? 'on' + (GOOD.includes(o) ? '' : ' x') : ''} onClick={() => setAns({ ...ans, [i.id]: o })}>{o}</button>)}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          <label>Notes (optional)<input className="f" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the next crew or a supervisor should know" /></label>
          {err && <div className="err">{err}</div>}
          <div className="modal-f">
            <span className={'muted small' + (bad.length ? ' fc-warn' : '')} style={{ marginRight: 'auto' }}>{bad.length ? bad.length + ' item' + (bad.length === 1 ? '' : 's') + ' need attention. Supervisors will be told.' : 'All good'}</span>
            <button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={submit} disabled={busy}>{busy ? 'Saving…' : 'Submit check'}</button>
          </div>
        </>
      )}
    </Modal>
  );
}
