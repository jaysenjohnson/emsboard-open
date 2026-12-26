import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { can, POSITIONS, ROLES, roleLabel } from '../../lib/perm.js';
import Modal from '../../components/Modal.jsx';
import { startViewAs } from '../../lib/viewAs.js';
import TransferPanel from '../../components/TransferPanel.jsx';


function UserModal({ u, me, onClose, onSaved }) {
  const isNew = !u;
  const [f, setF] = useState({ username: '', password: '', firstName: '', lastName: '', email: '', phone: '', role: 'member', position: 'EMT', status: 'active', isTrainee: false, isFto: false, ...(u || {}) });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [pw, setPw] = useState(''); const [msg, setMsg] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const self = u && u.id === me.id;
  const roles = ROLES.filter(([v]) => v === f.role || (v === 'admin' ? me.role === 'admin' : v === 'agency_admin' ? ['admin', 'agency_admin'].includes(me.role) : true));
  async function save() {
    if (isNew && (!f.username.trim() || !f.password)) return setErr('Username and password are required');
    setBusy(true);
    const body = { firstName: f.firstName, lastName: f.lastName, email: f.email, phone: f.phone, role: f.role, position: f.position, isTrainee: !!f.isTrainee, isFto: !!f.isFto };
    if (isNew) { body.username = f.username; body.password = f.password; } else { body.status = f.status; body.username = f.username; }
    if (self) { delete body.role; delete body.status; }
    const r = isNew ? await api('/api/users', { method: 'POST', body }) : await api('/api/users/' + u.id, { method: 'PUT', body });
    if (r.ok) onSaved(); else { setErr(r.msg || 'Could not save'); setBusy(false); }
  }
  async function resetPw() {
    if (pw.length < 6) return setMsg('Use at least 6 characters');
    const r = await api('/api/users/' + u.id + '/password', { method: 'PUT', body: { password: pw } });
    setMsg(r.ok ? 'Password reset. They must change it at next sign-in.' : r.msg || 'Failed'); if (r.ok) setPw('');
  }
  const [mfaOn, setMfaOn] = useState(null);
  useEffect(() => { if (u && !self) api('/api/admin/mfa-status').then((r) => r.ok && setMfaOn((r.users || []).find((x) => x.id === u.id) || false)); }, []); // eslint-disable-line
  async function resetMfa() {
    if (!window.confirm('Reset two-step sign-in for ' + (u.firstName || u.username) + '? They will be signed out and must set it up again at their next sign-in.')) return;
    const r = await api('/api/admin/users/' + u.id + '/mfa/reset', { method: 'POST' }); setMsg(r.msg || (r.ok ? 'Reset' : 'Failed')); if (r.ok) setMfaOn(false);
  }
  const inp = (k, label, type = 'text', dis) => <label>{label}<input className="f" type={type} value={f[k] ?? ''} onChange={set(k)} disabled={dis} /></label>;
  return (
    <Modal title={isNew ? 'Add person' : 'Edit ' + (u.firstName || u.username)} onClose={onClose} wide>
      <div className="form-grid">
        {inp('firstName', 'First name')}{inp('lastName', 'Last name')}
        {inp('username', 'Username', 'text', self)}
        {isNew && inp('password', 'Temporary password', 'password')}
        {inp('email', 'Email', 'email')}{inp('phone', 'Phone', 'tel')}
        <label>Role<select className="f" value={f.role} onChange={set('role')} disabled={self}>{roles.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select><span className="hint">{(ROLES.find((x) => x[0] === f.role) || [])[2]}</span></label>
        <label>Position<select className="f" value={f.position || ''} onChange={set('position')}><option value="">Not set</option>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select></label>
        {!isNew && <label>Status<select className="f" value={f.status} onChange={set('status')} disabled={self}><option value="active">Active</option><option value="inactive">Inactive</option></select></label>}
        <label className="inl"><input type="checkbox" checked={!!f.isFto} onChange={set('isFto')} /> FTO</label>
        <label className="inl"><input type="checkbox" checked={!!f.isTrainee} onChange={set('isTrainee')} /> Trainee</label>
        <div className="hint" style={{ gridColumn: '1 / -1', marginTop: -6 }}>FTOs can sign off trainees' task books. Trainees have a task book to complete.</div>
      </div>
      {err && <div className="err">{err}</div>}
      {!isNew && !self && (me.role === 'admin' || me.role === 'agency_admin') && <TransferPanel person={u} onMoved={onSaved} />}
      {!isNew && (
        <div className="link-form">
          <div className="muted small">Reset password</div>
          <div style={{ display: 'flex', gap: 8 }}><input className="f" type="text" placeholder="New temporary password" value={pw} onChange={(e) => setPw(e.target.value)} /><button className="ghost" onClick={resetPw}>Reset</button></div>
          {msg && <div className="muted">{msg}</div>}
          {!self && mfaOn !== null && <><div className="muted small" style={{ marginTop: 10 }}>Two-step sign-in: {mfaOn ? (mfaOn.method === 'email' ? 'on (email code)' : 'on (authenticator app)') : 'not set up yet'}</div>
            {mfaOn && <div><button className="ghost" onClick={resetMfa}>Reset two-step sign-in</button></div>}</>}
        </div>
      )}
      <div className="modal-f">{!isNew && !self && f.status !== 'inactive' && ROLES.findIndex((x) => x[0] === u.role) <= ROLES.findIndex((x) => x[0] === me.role) && <button className="ghost" style={{ marginRight: 'auto' }} onClick={() => startViewAs(u).then((m) => m && setErr(m))}>View as this person</button>}<button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={save} disabled={busy}>{busy ? 'Saving…' : isNew ? 'Add person' : 'Save changes'}</button></div>
    </Modal>
  );
}

export default function People({ user }) {
  const manage = can(user, 'users.manage');
  const [list, setList] = useState(null); const [q, setQ] = useState(''); const [modal, setModal] = useState(null); const [msg, setMsg] = useState('');
  const load = useCallback(async () => { const r = await api('/api/users'); if (r.ok) setList(r.users || []); }, []);
  useEffect(() => { load(); }, [load]);
  const rows = useMemo(() => (list || []).filter((u) => (u.firstName + ' ' + u.lastName + ' ' + u.username + ' ' + (u.position || '')).toLowerCase().includes(q.toLowerCase())), [list, q]);
  const rank = (r) => ROLES.findIndex((x) => x[0] === r);
  const viewable = (u) => u.id !== user.id && u.status !== 'inactive' && rank(u.role) <= rank(user.role);
  async function preview(u) { const m = await startViewAs(u); if (m) setMsg(m); }
  async function del(u) { if (!window.confirm(`Delete ${u.username}? This cannot be undone. To keep history, set them Inactive instead.`)) return; const r = await api('/api/users/' + u.id, { method: 'DELETE' }); setMsg(r.ok ? '' : r.msg || 'Could not delete'); load(); }
  return (
    <section className="card">
      <div className="page-head" style={{ marginBottom: 8 }}><input className="f" style={{ maxWidth: 260 }} placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} /><div className="grow" /><span className="muted">{rows.length} people</span>{manage && <button className="btn sm" onClick={() => setModal({ u: null })}>+ Add person</button>}</div>
      {msg && <div className="err">{msg}</div>}
      {list === null ? <div className="muted">Loading…</div> : (
        <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Name</th><th>Username</th><th>Position</th><th>Role</th><th>Status</th>{manage && <th />}</tr></thead><tbody>
          {rows.map((u) => (
            <tr key={u.id} className={u.status === 'inactive' ? 'dim' : ''}>
              <td>{u.firstName} {u.lastName}</td><td>{u.username}</td><td>{u.position || '—'}</td><td>{roleLabel(u.role)}{u.sharedFrom && <span className="tag" title={'Home agency: ' + (u.sharedFromName || u.sharedFrom)}>Shared</span>}{u.isFto && <span className="tag">FTO</span>}{u.isTrainee && <span className="tag">Trainee</span>}</td><td>{u.status}</td>
              {manage && (u.sharedFrom ? <td className="right muted small">Home: {u.sharedFromName || u.sharedFrom}</td> : <td className="right">{viewable(u) && <button className="ghost" onClick={() => preview(u)}>View as</button>}<button className="ghost" onClick={() => setModal({ u })}>Edit</button>{u.id !== user.id && <button className="ghost danger" onClick={() => del(u)}>Delete</button>}</td>)}
            </tr>
          ))}
        </tbody></table></div>
      )}
      {modal && <UserModal u={modal.u} me={user} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
    </section>
  );
}
