import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import AgencyForm, { logoSrc } from '../components/AgencyForm.jsx';
import Modal from '../components/Modal.jsx';
import DateInput from '../components/DateInput.jsx';
import Companies from '../components/Companies.jsx';

const PLAN = { starter: 'Starter $149 / 50 users', pro: 'Pro $249 / 150 users' };
const STATUSES = ['pending', 'active', 'past_due', 'suspended'];
const slugOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);

function Approve({ req, onClose, onDone }) {
  const parts = (req?.contactName || '').trim().split(/\s+/);
  const [f, setF] = useState({ slug: slugOf(req?.agencyName), name: req?.agencyName || '', shortName: (req?.agencyName || '').split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 10), city: req?.city || '', plan: req?.plan || 'starter', billingEmail: req?.email || '', adminUsername: '', adminFirstName: parts[0] || '', adminLastName: parts.slice(1).join(' '), adminPassword: '' });
  const [msg, setMsg] = useState(''); const [res, setRes] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function go() {
    if (!f.slug || !f.name) return setMsg('Slug and name are required');
    const body = { ...f, tagline: 'DISPATCH - OPERATIONS' + (f.city ? ' - ' + f.city.toUpperCase() : ''), accessRequestId: req?.id };
    if (!body.adminPassword) delete body.adminPassword;
    const r = await api('/api/superadmin/agencies', { method: 'POST', body });
    if (r.ok) setRes(r); else setMsg(r.msg || 'Could not create');
  }
  if (res) return (
    <Modal title="Agency created" onClose={() => { onDone(); onClose(); }}>
      <p>Created <b>{res.agency.name}</b> ({res.agency.id}).</p>
      {res.admin && <p>Admin login: <b>{res.admin.username}</b><br />Temporary password: <b>{res.tempPassword || 'the one you entered'}</b><br /><span className="muted">They must change it at first sign-in. Share it privately.</span></p>}
      <div className="modal-f"><button className="btn sm" onClick={() => { onDone(); onClose(); }}>Done</button></div>
    </Modal>
  );
  return (
    <Modal title={req ? 'Approve and create agency' : 'New agency'} onClose={onClose} wide>
      <div className="form-grid">
        <label>Agency ID (letters and digits)<input className="f" value={f.slug} onChange={(e) => setF({ ...f, slug: slugOf(e.target.value) })} /></label>
        <label>Agency name<input className="f" value={f.name} onChange={set('name')} /></label>
        <label>Short name<input className="f" maxLength={10} value={f.shortName} onChange={set('shortName')} /></label>
        <label>City<input className="f" value={f.city} onChange={set('city')} /></label>
        <label>Plan<select className="f" value={f.plan} onChange={set('plan')}>{Object.entries(PLAN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Billing email<input className="f" value={f.billingEmail} onChange={set('billingEmail')} /></label>
        <label>Admin username<input className="f" value={f.adminUsername} onChange={set('adminUsername')} /></label>
        <label>Admin first name<input className="f" value={f.adminFirstName} onChange={set('adminFirstName')} /></label>
        <label>Admin last name<input className="f" value={f.adminLastName} onChange={set('adminLastName')} /></label>
        <label>Admin password (blank = temporary)<input className="f" type="password" autoComplete="new-password" value={f.adminPassword} onChange={set('adminPassword')} /></label>
      </div>
      {msg && <div className="err">{msg}</div>}
      <div className="modal-f"><button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={go}>Create agency and admin</button></div>
    </Modal>
  );
}

function Row({ a, reload }) {
  const [open, setOpen] = useState(false); const [msg, setMsg] = useState('');
  const patch = async (b) => { const r = await api('/api/superadmin/agencies/' + a.id, { method: 'PATCH', body: b }); setMsg(r.ok ? 'Saved' : r.msg || 'Failed'); reload(); };
  async function del() {
    if (!window.confirm('Delete agency ' + a.id + '? This cannot be undone.')) return;
    const r = await api('/api/agencies/' + encodeURIComponent(a.id), { method: 'DELETE' }); if (!r.ok) setMsg(r.msg || 'Could not delete'); else reload();
  }
  return (
    <div className="pf-req" style={{ display: 'block' }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="pf-ico">{a.logo ? <img src={logoSrc(a.logo)} alt="" /> : (a.name || '?').slice(0, 1).toUpperCase()}</div>
        <div className="pf-info"><b>{a.name}</b><div className="muted small">{a.id} · {a.userCount} / {a.userLimit} users · trial ends {a.trialEndsAt ? String(a.trialEndsAt).slice(0, 10) : 'n/a'}</div></div>
        <div className="pf-acts"><select className="f sm" value={a.plan} onChange={(e) => patch({ plan: e.target.value })}><option value="starter">starter</option><option value="pro">pro</option><option value="custom">custom</option></select>
        <select className="f sm" value={a.status} onChange={(e) => patch({ status: e.target.value })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <button className="ghost" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Edit'}</button>
        <button className="ghost" onClick={del}>Delete</button></div>
      </div>
      {msg && <div className="muted small">{msg}</div>}
      {open && (
        <div style={{ marginTop: 12 }}>
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <label>User limit<input className="f" type="number" min="1" defaultValue={a.userLimit} onBlur={(e) => +e.target.value !== a.userLimit && patch({ userLimit: +e.target.value })} /></label>
            <label>Billing email<input className="f" defaultValue={a.billingEmail || ''} onBlur={(e) => e.target.value !== (a.billingEmail || '') && patch({ billingEmail: e.target.value })} /></label>
            <label>Trial ends<DateInput className="f" defaultValue={a.trialEndsAt ? String(a.trialEndsAt).slice(0, 10) : ''} onChange={(e) => e.target.value && e.target.value !== String(a.trialEndsAt || '').slice(0, 10) && patch({ trialEndsAt: new Date(e.target.value + 'T00:00:00Z').toISOString() })} /></label>
          </div>
          <AgencyForm agency={a} onSaved={reload} />
        </div>
      )}
    </div>
  );
}

export default function Platform() {
  const [reqs, setReqs] = useState(null); const [ags, setAgs] = useState(null); const [dlg, setDlg] = useState(null); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const [r, a] = await Promise.all([api('/api/superadmin/access-requests'), api('/api/superadmin/agencies')]);
    if (!r.ok || !a.ok) return setErr(r.msg || a.msg || 'Not allowed');
    setReqs(r.requests || []); setAgs(a.agencies || []);
  }, []);
  useEffect(() => { load(); }, [load]);
  async function removeReq(x) {
    if (!window.confirm('Delete the request from ' + x.agencyName + '? This removes it for good.')) return;
    const r = await api('/api/superadmin/access-requests/' + x.id, { method: 'DELETE' }); if (r.ok) load(); else setErr(r.msg || 'Could not delete');
  }
  async function clearHandled() {
    if (!window.confirm('Delete all approved and rejected requests? Waiting ones are kept.')) return;
    const r = await api('/api/superadmin/access-requests', { method: 'DELETE' }); if (r.ok) load(); else setErr(r.msg || 'Could not delete');
  }
  async function reject(id) { await api('/api/superadmin/access-requests/' + id, { method: 'PATCH', body: { status: 'rejected' } }); load(); }
  if (err) return <div className="card"><div className="err">{err}</div></div>;
  if (!reqs) return <div className="muted">Loading…</div>;
  const pending = reqs.filter((x) => x.status === 'pending');
  const users = ags.reduce((n, a) => n + (a.userCount || 0), 0);
  const active = ags.filter((a) => a.status === 'active').length;
  const trial = ags.filter((a) => a.trialEndsAt && new Date(a.trialEndsAt) > new Date()).length;
  return (
    <>
      <div className="page-head"><h1 className="page-title" style={{ margin: 0 }}>Platform</h1><div className="grow" /><button className="btn sm" onClick={() => setDlg({})}>+ New agency</button></div>
      <div className="stats pf-stats">
        <div className="stat"><div className="l">Waiting for approval</div><div className="v">{pending.length}</div><div className={'s ' + (pending.length ? 'warn' : 'muted')}>{pending.length ? 'Needs a decision' : 'All caught up'}</div></div>
        <div className="stat"><div className="l">Agencies</div><div className="v">{ags.length}</div><div className="s muted">{active} active</div></div>
        <div className="stat"><div className="l">Users</div><div className="v">{users}</div><div className="s muted">across all agencies</div></div>
        <div className="stat"><div className="l">In trial</div><div className="v">{trial}</div><div className="s muted">30-day pilots</div></div>
      </div>
      <div className="pf-sec"><h2>Access requests</h2>{pending.length ? <span className="muted">{pending.length} waiting</span> : null}<div className="grow" />{reqs.length > pending.length && <button className="ghost" onClick={clearHandled}>Clear handled ({reqs.length - pending.length})</button>}</div>
      {reqs.length === 0 ? <div className="card muted">No requests yet. Share the link <b>/request-access</b> with agencies who want to try EMSBoard.</div> : reqs.map((x) => (
        <div className={'pf-req' + (x.status === 'pending' ? ' new' : '')} key={x.id}>
          <div className="pf-ico">{(x.agencyName || '?').slice(0, 1).toUpperCase()}</div>
          <div className="pf-info"><b>{x.agencyName}</b> <span className="muted">{x.city}{x.crewSize ? ' · crew ' + x.crewSize : ''} · {x.plan}</span><div className="small">{x.contactName} · {x.email}{x.phone ? ' · ' + x.phone : ''}</div>{x.notes && <div className="muted small">{x.notes}</div>}</div>
          <div className="pf-acts"><span className={'tv-badge ' + (x.status === 'approved' ? 'ok' : x.status === 'rejected' ? 'bad' : 'info')}>{x.status}</span>
          {x.status === 'pending' && <><button className="btn sm" onClick={() => setDlg({ req: x })}>Approve</button><button className="ghost" onClick={() => reject(x.id)}>Reject</button></>}
          <button className="ghost" title="Delete this request" onClick={() => removeReq(x)}>Delete</button></div>
        </div>
      ))}
      <div className="pf-sec"><h2>Agencies</h2><span className="muted">{ags.length}</span></div>
      {ags.map((a) => <Row key={a.id} a={a} reload={load} />)}
      <Companies />
      {dlg && <Approve req={dlg.req} onClose={() => setDlg(null)} onDone={load} />}
    </>
  );
}
