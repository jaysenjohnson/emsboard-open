import { FLEET_TYPES } from '../fleetTypes.js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { can } from '../lib/perm.js';
import { STATUS_LABEL } from '../lib/shifts.js';
import Modal from '../components/Modal.jsx';
import FleetCheck from '../components/FleetCheck.jsx';

const TYPES = FLEET_TYPES;

function maintAlerts(u) {
  const a = [];
  if (u.nextServiceDate) {
    const days = Math.ceil((new Date(u.nextServiceDate) - new Date()) / 86400000);
    if (days < 0) a.push({ t: 'bad', m: `Service overdue by ${Math.abs(days)} days` }); else if (days <= 14) a.push({ t: 'warn', m: `Service due in ${days} days` });
  }
  if (u.nextServiceMiles && u.odometer) {
    const left = u.nextServiceMiles - u.odometer;
    if (left < 0) a.push({ t: 'bad', m: `Service overdue by ${Math.abs(left)} mi` }); else if (left <= 500) a.push({ t: 'warn', m: `Service in ${left} mi` });
  }
  if ((u.fuel ?? 100) <= 25) a.push({ t: 'warn', m: `Low fuel ${u.fuel}%` });
  return a;
}

function UnitModal({ unit, onClose, onSaved }) {
  const [f, setF] = useState({ unitNumber: '', type: 'AMBULANCE', station: '', odometer: '', fuel: 100, year: '', make: '', model: '', vin: '', plate: '', lastService: '', nextServiceDate: '', nextServiceMiles: '', notes: '', ...(unit || {}) });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const inp = (k, label, type = 'text') => <label>{label}<input className="f" type={type} value={f[k] ?? ''} onChange={set(k)} /></label>;
  async function save() {
    if (!String(f.unitNumber).trim()) return setErr('Unit number is required');
    setBusy(true);
    const body = { ...f }; delete body.equipment; delete body.supplies; delete body.id;
    const r = unit ? await api('/api/fleet-units/' + unit.id, { method: 'PUT', body }) : await api('/api/fleet-units', { method: 'POST', body });
    if (r.ok) onSaved(); else { setErr(r.msg || 'Could not save'); setBusy(false); }
  }
  return (
    <Modal title={unit ? 'Edit unit ' + unit.unitNumber : 'Add unit'} onClose={onClose} wide>
      <div className="form-grid">
        {inp('unitNumber', 'Unit # (e.g. Medic 1)')}
        <label>Fleet type<select className="f" value={f.type} onChange={set('type')}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {inp('station', 'Station')}{inp('odometer', 'Odometer', 'number')}{inp('fuel', 'Fuel %', 'number')}
        {inp('year', 'Year')}{inp('make', 'Make')}{inp('model', 'Model')}{inp('vin', 'VIN (last 6 ok)')}{inp('plate', 'Plate')}
        {inp('lastService', 'Last service', 'date')}{inp('nextServiceDate', 'Next service date', 'date')}{inp('nextServiceMiles', 'Next service at miles', 'number')}
      </div>
      <label>Notes<input className="f" value={f.notes || ''} maxLength={500} onChange={set('notes')} placeholder="Maintenance / equipment / supply notes" /></label>
      {err && <div className="err">{err}</div>}
      <div className="modal-f"><button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={save} disabled={busy}>{busy ? 'Saving…' : unit ? 'Save changes' : 'Add unit'}</button></div>
    </Modal>
  );
}

function HistoryModal({ unit, onClose }) {
  const [rows, setRows] = useState(null); const [open, setOpen] = useState(null); const [det, setDet] = useState({});
  useEffect(() => { api('/api/fleet-checks?days=30&unit=' + encodeURIComponent(unit.unitNumber)).then((r) => setRows(r.ok ? r.checks : [])); }, [unit]);
  async function toggle(id) { setOpen(open === id ? null : id); if (!det[id]) { const r = await api('/api/fleet-checks/' + id); if (r.ok) setDet((d) => ({ ...d, [id]: r })); } }
  return (
    <Modal title={'Checks: ' + unit.unitNumber} onClose={onClose}>
      {rows === null ? <div className="muted">Loading…</div> : !rows.length ? <div className="muted">No checks in the last 30 days.</div> : rows.map((c) => (
        <div key={c.id} className="hist-row">
          <button className="hist-h" onClick={() => toggle(c.id)}><b>{c.date}</b><span>{c.by}</span><span className={c.problems ? 'fc-warn' : 'muted'}>{c.problems ? c.problems + ' flagged' : 'All good'}</span></button>
          {open === c.id && det[c.id] && <div className="hist-d">{det[c.id].results.filter((x) => !['Good', 'Stocked', 'N/A'].includes(x.status)).map((x, i) => <div key={i}>{x.item}: <b>{x.status}</b></div>)}{!det[c.id].results.some((x) => !['Good', 'Stocked', 'N/A'].includes(x.status)) && <div className="muted">Everything was fine.</div>}<div className="muted small">{[c.odometer != null ? 'Odometer ' + c.odometer : '', c.fuel != null ? 'Fuel ' + c.fuel + '%' : ''].filter(Boolean).join(' · ')}{det[c.id].check.notes ? ' · ' + det[c.id].check.notes : ''}</div></div>}
        </div>
      ))}
    </Modal>
  );
}

export default function Fleet({ user }) {
  const manage = can(user, 'dispatch.manage');
  const [units, setUnits] = useState(null); const [status, setStatus] = useState({}); const [modal, setModal] = useState(null); const [checks, setChecks] = useState({}); const [chk, setChk] = useState(null); const [hist, setHist] = useState(null); const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const r = await api('/api/fleet-units'); if (r.ok) setUnits(r.fleetUnits || []);
    const d = await api('/api/dashboard'); if (d.ok) setStatus(d.unitStatuses || {});
    const c = await api('/api/fleet-checks/status'); if (c.ok) setChecks(Object.fromEntries((c.checks || []).map((x) => [x.unit, x])));
  }, []);
  useEffect(() => { load(); }, [load]);
  const alerts = useMemo(() => (units || []).flatMap((u) => maintAlerts(u).map((a) => ({ ...a, unit: u.unitNumber }))), [units]);
  async function del(u) { if (!window.confirm(`Delete unit ${u.unitNumber}?`)) return; const r = await api('/api/fleet-units/' + u.id, { method: 'DELETE' }); setMsg(r.ok ? '' : r.msg || 'Could not delete'); load(); }

  return (
    <>
      <div className="page-head"><h1 className="page-title" style={{ margin: 0 }}>Fleet</h1><span className="muted">{units && units.length ? units.filter((u) => checks[u.unitNumber]).length + ' of ' + units.length + ' checked today' : 'Maintenance, equipment and supplies'}</span><div className="grow" />{manage && <button className="btn sm" onClick={() => setModal({ unit: null })}>+ Add unit</button>}</div>
      {msg && <div className="note">{msg}</div>}
      {alerts.length > 0 && <div className="gap-alert">{alerts.map((a, i) => <div key={i}>{a.t === 'bad' ? '🔴' : '🟡'} <b>{a.unit}</b>: {a.m}</div>)}</div>}
      {units === null ? <div className="muted">Loading…</div> : !units.length ? <div className="card empty">No fleet units yet.{manage ? ' Add your first unit.' : ''}</div> : (
        <div className="fleet-grid">
          {units.map((u) => {
            const live = (status[u.unitNumber] || {}).status || 'AVAILABLE'; const al = maintAlerts(u); const ck = checks[u.unitNumber]; const prob = ck ? ck.issues.map((x) => x.item + (x.status === 'Low' ? ' LOW' : x.status === 'Needs attention' ? ' NEEDS ATTENTION' : ' OUT')) : [];
            return (
              <section className="card" key={u.id}>
                <div className="dtop"><div><b className="dunit">{u.unitNumber}</b> <span className="muted">{TYPES.find((t) => t[0] === u.type)?.[1] || u.type}</span></div><span className={'sbadge ' + (live === 'OUT_OF_SERVICE' ? 'bad' : live === 'AVAILABLE' ? 'ok' : 'info')}>{STATUS_LABEL[live] || live}</span></div>
                <div className="muted" style={{ marginTop: 4 }}>{[u.year, u.make, u.model].filter(Boolean).join(' ')}{u.station ? ' · ' + u.station : ''} · Odo {u.odometer ?? 0} · Fuel {u.fuel ?? 100}%{u.plate ? ' · ' + u.plate : ''}</div>
                {al.map((a, i) => <div key={i} className={'s ' + a.t}>{a.t === 'bad' ? '🔴' : '🟡'} {a.m}</div>)}
                {ck ? <div className={'s ' + (prob.length ? 'warn' : 'ok')}>{prob.length ? '⚠️ ' + prob.slice(0, 4).join(' · ') + (prob.length > 4 ? ` · +${prob.length - 4} more` : '') : '✓ Checked today, all good'} <span className="muted">· {ck.by}, {new Date(ck.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div> : <div className="s warn">Not checked today</div>}
                <div className="muted small">Last service {u.lastService || '—'} · Next {u.nextServiceDate || '—'}{u.nextServiceMiles ? ' @ ' + u.nextServiceMiles + ' mi' : ''}{u.notes ? ' · ' + u.notes : ''}</div>
                <div className="acts-row"><button className="btn sm" onClick={() => setChk(u)}>{ck ? 'Check again' : 'Daily check'}</button>{manage && <><button className="ghost" onClick={() => setHist(u)}>History</button><button className="ghost" onClick={() => setModal({ unit: u })}>Edit</button><button className="ghost danger" onClick={() => del(u)}>Delete</button></>}</div>
              </section>
            );
          })}
        </div>
      )}
      {chk && <FleetCheck unit={chk} onClose={() => setChk(null)} onDone={(n) => { setChk(null); setMsg(n ? 'Check saved. ' + n + ' item' + (n === 1 ? '' : 's') + ' flagged, supervisors have been told.' : 'Check saved. Thank you.'); load(); }} />}
      {hist && <HistoryModal unit={hist} onClose={() => setHist(null)} />}
      {modal && <UnitModal unit={modal.unit} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
    </>
  );
}
