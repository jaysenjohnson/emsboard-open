import { useEffect, useState } from 'react';
import { api } from '../../api.js';

export function Coverage({ canEdit }) {
  const [c, setC] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/coverage-config').then((r) => r.ok && setC(r.config)); }, []);
  if (!c) return <div className="muted">Loading…</div>;
  const set = (k) => (e) => setC({ ...c, [k]: e.target.value });
  async function save() { const r = await api('/api/coverage-config', { method: 'POST', body: c }); setMsg(r.ok ? 'Saved. Coverage re-checked.' : r.msg || 'Failed'); }
  const fld = (k, label, hint) => <label>{label}<input className="f" type="number" min="0" value={c[k]} onChange={set(k)} disabled={!canEdit} /><small className="muted">{hint}</small></label>;
  return (
    <section className="card">
      <h2>Coverage targets</h2><p className="muted" style={{ marginTop: 0 }}>The dashboard raises a gap alert when a shift day falls below these numbers.</p>
      <div className="form-grid">
        {fld('minAmbulances', 'Minimum ambulances', 'Units on shift at once')}{fld('minWheelchairs', 'Minimum wheelchair units', 'Units on shift at once')}
        {fld('minPerAmbulance', 'Crew per ambulance', 'People needed per unit')}{fld('minPerWheelchair', 'Crew per wheelchair unit', 'People needed per unit')}
      </div>
      {canEdit ? <div style={{ marginTop: 12 }}><button className="btn sm" onClick={save}>Save</button> <span className="muted">{msg}</span></div> : <div className="muted">Only agency admins can change these.</div>}
    </section>
  );
}

const FEATURES = [['dashboard', 'Dashboard'], ['units', 'Dispatch / units'], ['fleet', 'Fleet'], ['shifts', 'Shifts & crew'], ['calendar', 'Calendar'], ['safety', 'Safety & incidents'], ['training', 'Training']];
export function Features({ canEdit }) {
  const [dis, setDis] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/features').then((r) => r.ok && setDis(r.disabled || [])); }, []);
  if (!dis) return <div className="muted">Loading…</div>;
  const toggle = (id) => setDis(dis.includes(id) ? dis.filter((x) => x !== id) : [...dis, id]);
  async function save() { const r = await api('/api/features', { method: 'POST', body: { disabled: dis } }); setMsg(r.ok ? 'Saved. People see the change when they reload.' : r.msg || 'Failed'); }
  return (
    <section className="card">
      <h2>Features</h2><p className="muted" style={{ marginTop: 0 }}>Turn off the parts your agency does not use.</p>
      {FEATURES.map(([id, l]) => <label className="chk" key={id}><span>{l}</span><input type="checkbox" checked={!dis.includes(id)} disabled={!canEdit} onChange={() => toggle(id)} /></label>)}
      {canEdit ? <div style={{ marginTop: 12 }}><button className="btn sm" onClick={save}>Save</button> <span className="muted">{msg}</span></div> : <div className="muted">Only agency admins can change these.</div>}
    </section>
  );
}

const HOLIDAYS = [['christmas', 'Christmas', '1 Dec to 2 Jan'], ['thanksgiving', 'Thanksgiving', 'the week of'], ['halloween', 'Halloween', '20 Oct to 1 Nov'], ['valentines', "Valentine's Day", '10 to 15 Feb'], ['easter', 'Easter', 'Good Friday to Easter Monday'], ['memorial', 'Memorial Day', 'the weekend'], ['independence', 'Independence Day', '1 to 5 Jul']];
export function HolidayThemes({ canEdit }) {
  const [t, setT] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/holiday-themes').then((r) => r.ok && setT(r.holidayThemes)); }, []);
  if (!t) return <div className="muted">Loading…</div>;
  const set = (k, v) => setT({ ...t, [k]: v });
  async function save() { const r = await api('/api/holiday-themes', { method: 'POST', body: t }); setMsg(r.ok ? 'Saved. TV displays pick it up within a minute.' : r.msg || 'Failed'); }
  return (
    <section className="card">
      <h2>Holiday themes</h2><p className="muted" style={{ marginTop: 0 }}>Seasonal decorations on the TV displays. They switch on and off by date by themselves.</p>
      <label className="chk"><span><b>Holiday themes</b></span><input type="checkbox" checked={t.enabled !== false} disabled={!canEdit} onChange={(e) => set('enabled', e.target.checked)} /></label>
      {HOLIDAYS.map(([k, l, when]) => <label className="chk" key={k} style={{ opacity: t.enabled === false ? 0.5 : 1 }}><span>{l} <span className="muted">· {when}</span></span><input type="checkbox" checked={t[k] !== false} disabled={!canEdit || t.enabled === false} onChange={(e) => set(k, e.target.checked)} /></label>)}
      {canEdit ? <div style={{ marginTop: 12 }}><button className="btn sm" onClick={save}>Save</button> <span className="muted">{msg}</span></div> : <div className="muted">Only agency admins can change these.</div>}
    </section>
  );
}

export function AgencyTheme({ canEdit }) {
  const [t, setT] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/theme').then((r) => r.ok && setT(r.agencyDefault || 'device')); }, []);
  if (!t) return null;
  async function save(v) { setT(v); const r = await api('/api/theme/agency-default', { method: 'PUT', body: { theme: v } }); setMsg(r.ok ? 'Saved. Applies to people who have not chosen their own.' : r.msg || 'Failed'); }
  return (
    <section className="card">
      <h2>Default appearance</h2><p className="muted" style={{ marginTop: 0 }}>What people see until they pick light or dark for themselves.</p>
      <select className="f" style={{ maxWidth: 260 }} value={t} disabled={!canEdit} onChange={(e) => save(e.target.value)}><option value="device">Match each device</option><option value="light">Light</option><option value="dark">Dark</option></select>
      <span className="muted"> {msg}</span>
    </section>
  );
}
