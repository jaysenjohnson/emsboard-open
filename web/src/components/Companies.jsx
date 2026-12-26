import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, apiForm } from '../api.js';
import { logoSrc } from './AgencyForm.jsx';

function Company({ c, unattached, people, reload }) {
  const [msg, setMsg] = useState(''); const [name, setName] = useState(c.name); const [ag, setAg] = useState(''); const [pa, setPa] = useState(''); const file = useRef(null);
  const run = async (p, ok) => { const r = await p; setMsg(r.ok ? (ok || '') : r.msg || 'Failed'); if (r.ok) reload(); return r; };
  const taken = new Set(c.admins.map((a) => a.userId));
  const pick = people.filter((u) => !taken.has(u.id));
  async function upload(e) { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const fd = new FormData(); fd.append('logo', f); run(apiForm('/api/parents/' + c.id + '/logo', fd), 'Logo updated'); }
  function del() { if (window.confirm('Delete ' + c.name + '? Its agencies stay, but are no longer grouped, and its Parent Admins lose that access.')) run(api('/api/parents/' + c.id, { method: 'DELETE' })); }
  return (
    <div className="card co-card">
      <div className="co-top">
        <div className="pf-ico">{c.logo ? <img src={logoSrc(c.logo)} alt="" /> : (c.name || '?').slice(0, 1).toUpperCase()}</div>
        <input className="f co-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== c.name && run(api('/api/parents/' + c.id, { method: 'PUT', body: { name } }), 'Saved')} aria-label="Company name" />
        <div className="grow" />
        <Link className="ghost" to={'/parent/' + c.id}>Roll-up</Link>
        <button className="ghost" onClick={() => file.current.click()}>{c.logo ? 'Change logo' : 'Add logo'}</button>
        {c.logo && <button className="ghost" onClick={() => run(api('/api/parents/' + c.id + '/logo', { method: 'DELETE' }), 'Logo removed')}>Remove logo</button>}
        <button className="ghost danger" onClick={del}>Delete</button>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={upload} />
      </div>
      <div className="co-sec"><div className="muted small">Agencies ({c.agencies.length})</div>
        <div className="co-chips">{c.agencies.map((a) => <span className="co-chip" key={a.id}>{a.name}<button aria-label={'Take ' + a.name + ' out of ' + c.name} title="Take out of this company" onClick={() => window.confirm('Take ' + a.name + ' out of ' + c.name + '?') && run(api('/api/parents/' + c.id + '/agencies/' + encodeURIComponent(a.id), { method: 'DELETE' }))}>✕</button></span>)}{c.agencies.length === 0 && <span className="muted small">None yet</span>}</div>
        <div className="co-add"><select className="f" value={ag} onChange={(e) => setAg(e.target.value)}><option value="">Add an agency…</option>{unattached.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><button className="btn sm" disabled={!ag} onClick={async () => { const r = await run(api('/api/parents/' + c.id + '/agencies', { method: 'POST', body: { agencyId: ag } })); if (r.ok) setAg(''); }}>Add</button></div>
      </div>
      <div className="co-sec"><div className="muted small">Parent Admins ({c.admins.length}). They get Agency Admin power in every agency above.</div>
        <div className="co-chips">{c.admins.map((a) => <span className="co-chip" key={a.userId}>{a.name} <span className="muted small">({a.username})</span><button aria-label={'Remove ' + a.name} title="Remove" onClick={() => window.confirm('Remove ' + a.name + ' as a Parent Admin of ' + c.name + '?') && run(api('/api/parents/' + c.id + '/admins/' + a.userId, { method: 'DELETE' }))}>✕</button></span>)}{c.admins.length === 0 && <span className="muted small">None yet</span>}</div>
        <div className="co-add"><select className="f" value={pa} onChange={(e) => setPa(e.target.value)}><option value="">Add a Parent Admin…</option>{pick.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.username}) · {u.agency}</option>)}</select><button className="btn sm" disabled={!pa} onClick={async () => { const r = await run(api('/api/parents/' + c.id + '/admins', { method: 'POST', body: { userId: +pa } })); if (r.ok) setPa(''); }}>Add</button></div>
      </div>
      {msg && <div className="muted small">{msg}</div>}
    </div>
  );
}

// Platform page: companies that own several agencies. Site Admin only.
export default function Companies() {
  const [d, setD] = useState(null); const [people, setPeople] = useState([]); const [name, setName] = useState(''); const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const [p, u, a] = await Promise.all([api('/api/parents'), api('/api/users?agency=all'), api('/api/superadmin/agencies')]);
    if (p.ok) setD(p);
    const an = {}; (a.agencies || []).forEach((x) => { an[x.id] = x.name; });
    if (u.ok) setPeople((u.users || []).filter((x) => x.role !== 'admin' && x.status !== 'inactive').map((x) => ({ id: x.id, username: x.username, name: ((x.firstName || '') + ' ' + (x.lastName || '')).trim() || x.username, agency: an[x.agencyId] || x.agencyId })).sort((x, y) => x.name.localeCompare(y.name)));
  }, []);
  useEffect(() => { load(); }, [load]);
  async function create(e) { e.preventDefault(); if (!name.trim()) return; const r = await api('/api/parents', { method: 'POST', body: { name } }); setMsg(r.ok ? '' : r.msg || 'Could not create'); if (r.ok) { setName(''); load(); } }
  if (!d) return null;
  return (
    <>
      <div className="pf-sec"><h2>Companies</h2><span className="muted">{d.parents.length}</span><div className="grow" /></div>
      <form className="co-new" onSubmit={create}><input className="f" placeholder="New company, for example Regional Ambulance Family of Companies" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /><button className="btn sm" disabled={!name.trim()}>Create company</button></form>
      {msg && <div className="err">{msg}</div>}
      {d.parents.length === 0 && <div className="card muted">A company groups several agencies under one owner. Create one, add its agencies, then name its Parent Admins.</div>}
      {d.parents.map((c) => <Company key={c.id} c={c} unattached={d.unattached || []} people={people} reload={load} />)}
    </>
  );
}
