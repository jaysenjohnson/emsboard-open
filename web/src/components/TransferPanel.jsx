import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ROLES, roleLabel } from '../lib/perm.js';

const ROLE_CHOICES = ROLES.filter(([v]) => v !== 'admin');

// Inside the Edit person window: move someone to another agency, or let them work at a second one. Hidden unless the server says you may.
export default function TransferPanel({ person, onMoved }) {
  const [o, setO] = useState(null); const [form, setForm] = useState(null); const [msg, setMsg] = useState(''); const [warn, setWarn] = useState(null); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const r = await api('/api/transfers/options?userId=' + person.id); setO(r.ok ? r : false); } catch { setO(false); } }, [person.id]);
  useEffect(() => { load(); }, [load]);
  if (!o) return null;
  const start = (mode) => { setMsg(''); setWarn(null); setForm({ mode, toAgencyId: '', role: ROLE_CHOICES.some(([v]) => v === person.role) ? person.role : 'member' }); };
  async function go(confirm) {
    setBusy(true); setMsg('');
    const r = await api('/api/transfers', { method: 'POST', body: { userId: person.id, toAgencyId: form.toAgencyId, mode: form.mode, role: form.role, confirm: confirm === true } });
    setBusy(false);
    if (r.ok) { if (form.mode === 'move') return onMoved(); setForm(null); setWarn(null); setMsg('Access added'); load(); return; }
    if (r.needsConfirm) return setWarn(r.msg); setMsg(r.msg || 'Could not complete');
  }
  async function remove(a) {
    if (!window.confirm('Take ' + o.person.name + ' off ' + a.name + '? Their upcoming shifts there become open shifts.')) return;
    const r = await api('/api/transfers/access', { method: 'DELETE', body: { userId: person.id, agencyId: a.agencyId } }); setMsg(r.ok ? 'Access removed' : r.msg || 'Could not remove'); load();
  }
  const dest = o.destinations || [];
  return (
    <div className="link-form xfer">
      <div className="muted small">Agencies</div>
      <div>Home agency: <b>{o.person.homeAgencyName}</b></div>
      {o.access.map((a) => <div className="xfer-row" key={a.agencyId}><span>Also works at <b>{a.name}</b> as {roleLabel(a.role)}</span>{a.canRemove && <button className="ghost danger" onClick={() => remove(a)}>Remove</button>}</div>)}
      {!form && dest.length > 0 && <div className="xfer-acts"><button className="ghost" onClick={() => start('move')}>Move to another agency</button><button className="ghost" onClick={() => start('add')}>Also let them work at another agency</button></div>}
      {!form && !dest.length && !o.access.length && <div className="muted small">You do not administer another agency to move them to.</div>}
      {form && (
        <div className="xfer-form">
          <div className="muted small">{form.mode === 'move' ? 'Their home agency changes. They keep their profile, certifications and training. Their shift history stays with ' + o.person.homeAgencyName + '.' : 'They keep their home agency and can switch between the two from the top of the screen.'}</div>
          <div className="form-grid">
            <label>Agency<select className="f" value={form.toAgencyId} onChange={(e) => { setForm({ ...form, toAgencyId: e.target.value }); setWarn(null); }}><option value="">Choose…</option>{dest.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label>Role there<select className="f" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{ROLE_CHOICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          </div>
          {warn && <div className="err">{warn}</div>}
          {msg && <div className="err">{msg}</div>}
          <div className="xfer-acts"><button className="ghost" onClick={() => { setForm(null); setWarn(null); setMsg(''); }}>Cancel</button>
            {warn ? <button className="btn sm" disabled={busy} onClick={() => go(true)}>Move anyway</button> : <button className="btn sm" disabled={busy || !form.toAgencyId} onClick={() => go(false)}>{busy ? 'Working…' : form.mode === 'move' ? 'Move' : 'Give access'}</button>}</div>
        </div>
      )}
      {!form && msg && <div className="muted small">{msg}</div>}
    </div>
  );
}
