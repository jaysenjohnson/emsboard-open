import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api.js';
import { logoSrc } from '../components/AgencyForm.jsx';
import { AgencyDot, switchAgency } from '../components/AgencySwitcher.jsx';

const sum = (rows, k) => rows.reduce((n, r) => n + (r[k] || 0), 0);

// Roll-up for a parent company: every agency under it on one screen.
export default function Parent({ user }) {
  const { pid } = useParams(); const id = pid || (user.parentAdminOf && user.parentAdminOf.id);
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const load = useCallback(async () => { if (!id) return setErr('No company'); const r = await api('/api/parents/' + encodeURIComponent(id) + '/overview'); if (r.ok) { setD(r); setErr(''); } else setErr(r.msg || 'Could not load'); }, [id]);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);
  if (err) return <div className="card"><div className="err">{err}</div></div>;
  if (!d) return <div className="muted">Loading…</div>;
  const rows = d.agencies, canOpen = (a) => (user.access || []).some((x) => x.agencyId === a.agencyId);
  const units = sum(rows, 'fleetUnits'), checked = sum(rows, 'fleetChecked'), probs = sum(rows, 'fleetProblems'), short = sum(rows, 'shortUnits');
  async function open(a) { setBusy(a.agencyId); const m = await switchAgency(a.agencyId); if (m) { setErr(m); setBusy(''); } }
  return (
    <>
      <div className="page-head par-head">
        {d.parent.logo ? <img className="par-logo" src={logoSrc(d.parent.logo)} alt="" /> : null}
        <div><h1 className="page-title" style={{ margin: 0 }}>{d.parent.name}</h1><div className="muted small">{rows.length} agenc{rows.length === 1 ? 'y' : 'ies'} · today, {d.date}</div></div>
      </div>
      <div className="stats pf-stats">
        <div className="stat"><div className="l">People</div><div className="v">{sum(rows, 'people')}</div><div className="s muted">active, across all agencies</div></div>
        <div className="stat"><div className="l">Units on today</div><div className="v">{sum(rows, 'unitsOnToday')}</div><div className={'s ' + (short ? 'bad' : 'muted')}>{short ? short + ' short of crew' : 'all fully crewed'}</div></div>
        <div className="stat"><div className="l">Open shifts</div><div className="v">{sum(rows, 'openShifts')}</div><div className="s muted">today and later</div></div>
        <div className="stat"><div className="l">Fleet checks today</div><div className="v">{checked}<span className="muted"> / {units}</span></div><div className={'s ' + (probs ? 'warn' : 'muted')}>{probs ? probs + ' with problems' : 'no problems found'}</div></div>
      </div>
      <div className="par-grid">
        {rows.map((a) => (
          <div className="card par-card" key={a.agencyId}>
            <div className="par-top"><AgencyDot a={a} size={40} /><div className="grow"><b>{a.name}</b><div className="muted small">{[a.city, a.state].filter(Boolean).join(', ') || a.agencyId}</div></div>
              {a.agencyId === user.agencyId ? <span className="ag-here">You are here</span> : canOpen(a) ? <button className="ghost" disabled={!!busy} onClick={() => open(a)}>{busy === a.agencyId ? '…' : 'Open'}</button> : null}</div>
            <div className="par-nums">
              <div><span className="n">{a.people}</span><span className="k">people{a.shared ? ' (+' + a.shared + ' shared)' : ''}</span></div>
              <div><span className="n">{a.unitsOnToday}</span><span className="k">units on</span></div>
              <div className={a.shortUnits ? 'bad' : ''}><span className="n">{a.shortUnits}</span><span className="k">short</span></div>
              <div className={a.openShifts ? 'warn' : ''}><span className="n">{a.openShifts}</span><span className="k">open shifts</span></div>
              <div className={a.fleetProblems ? 'warn' : a.fleetUnits && a.fleetChecked < a.fleetUnits ? 'dim' : ''}><span className="n">{a.fleetChecked}/{a.fleetUnits}</span><span className="k">fleet checked</span></div>
            </div>
          </div>
        ))}
        {rows.length === 0 && <div className="card muted">No agencies are in this company yet. A Site Admin adds them on the Platform page.</div>}
      </div>
    </>
  );
}
