import { useEffect, useRef, useState } from 'react';
import { api, setToken } from '../api.js';
import { roleLabel } from '../lib/perm.js';
import { logoSrc } from './AgencyForm.jsx';

// Switch the agency you are working in. A new sign-in token says which agency, and the whole page reloads so nothing from the old agency stays on screen.
export async function switchAgency(agencyId) {
  const r = await api('/api/agency/switch', { method: 'POST', body: { agencyId } });
  if (!r.ok) return r.msg || 'Could not switch';
  setToken(r.token); window.location.assign(import.meta.env.BASE_URL); return '';
}

export function AgencyDot({ a, size = 28 }) {
  return <span className="ag-dot" style={{ width: size, height: size }}>{a.logo ? <img src={logoSrc(a.logo)} alt="" /> : (a.name || '?').slice(0, 1).toUpperCase()}</span>;
}

const VIA = { home: 'Home', shared: 'Shared with you', parent: 'Company' };

export default function AgencySwitcher({ user }) {
  const list = user.access || [];
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', away); return () => document.removeEventListener('mousedown', away);
  }, [open]);
  if (list.length < 2) return null;
  const here = list.find((a) => a.agencyId === user.agencyId) || list[0];
  const sorted = list.slice().sort((x, y) => (x.via === 'home' ? -1 : y.via === 'home' ? 1 : String(x.name).localeCompare(String(y.name))));
  async function go(a) {
    if (a.agencyId === user.agencyId) return setOpen(false);
    setBusy(a.agencyId); setErr(''); const m = await switchAgency(a.agencyId); if (m) { setErr(m); setBusy(''); }
  }
  return (
    <div className="bell-wrap" ref={box}>
      <button className="hbtn ag-btn" onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open} title="Switch agency">
        <AgencyDot a={{ name: here.name, logo: here.logo }} size={22} /><span className="ag-name">{here.shortName || here.name}</span><i aria-hidden="true">▾</i>
      </button>
      {open && (
        <div className="pop ag-pop" role="listbox">
          <div className="ag-h">Work in</div>
          {sorted.map((a) => (
            <button key={a.agencyId} role="option" aria-selected={a.agencyId === user.agencyId} className={'ag-row' + (a.agencyId === user.agencyId ? ' on' : '')} onClick={() => go(a)} disabled={!!busy}>
              <AgencyDot a={a} /><span className="ag-t"><b>{a.name}</b><span className="muted small">{roleLabel(a.role)} · {VIA[a.via] || ''}</span></span>
              {a.agencyId === user.agencyId ? <span className="ag-here">Here</span> : busy === a.agencyId ? <span className="muted small">…</span> : null}
            </button>
          ))}
          {err && <div className="err" style={{ margin: '6px 10px' }}>{err}</div>}
        </div>
      )}
    </div>
  );
}
