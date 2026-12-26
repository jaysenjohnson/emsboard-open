import { useCallback, useEffect, useState } from 'react';
import { copyText } from '../../lib/copy.js';
import { api } from '../../api.js';
import Modal from '../../components/Modal.jsx';

const NOTIF_LABEL = { shift_posted: 'New shift posted', shift_changed: 'Shift changed', shift_deleted: 'Shift removed', coverage_gap: 'Coverage gap and call-outs', shift_open: 'Open shift needs crew', fleet_issue: 'Fleet check problems', safety_message: 'Safety message', event_new: 'New event', event_changed: 'Event changed', event_deleted: 'Event removed', timeoff_request: 'Shift requests', weather_alert: 'Weather alert', user_added: 'New person added', role_changed: 'Role changed', incident_new: 'New incident report', access_request: 'Access request', message_new: 'New message' };

export function MyNotifications() {
  const [d, setD] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/notifications/prefs').then((r) => r.ok && setD(r)); }, []);
  if (!d) return <div className="muted">Loading…</div>;
  const p = d.prefs;
  const setIn = (k) => (e) => setD({ ...d, prefs: { ...p, [k]: e.target.checked } });
  const setEm = (k) => (e) => setD({ ...d, prefs: { ...p, emailTypes: { ...p.emailTypes, [k]: e.target.checked } } });
  async function save() { const r = await api('/api/notifications/prefs', { method: 'POST', body: p }); setMsg(r.ok ? 'Saved' : r.msg || 'Failed'); }
  return (
    <section className="card">
      <h2>My notifications</h2>
      <p className="muted" style={{ marginTop: 0 }}>Choose what shows in your bell and what is also emailed to you.</p>
      {!d.smtpConfigured && <div className="note">Email is not set up for this site yet, so only in-app notifications are sent.</div>}
      {!d.email && d.smtpConfigured && <div className="note">Add an email address to your profile to get email.</div>}
      <label className="chk"><span><b>Send me email</b></span><input type="checkbox" checked={!!p.emailEnabled} disabled={!d.email || !d.smtpConfigured} onChange={setIn('emailEnabled')} /></label>
      <table className="tbl"><thead><tr><th>Type</th><th>In app</th><th>Email</th></tr></thead><tbody>
        {d.types.map((t) => <tr key={t}><td>{NOTIF_LABEL[t] || t}</td><td><input type="checkbox" checked={!!p[t]} onChange={setIn(t)} /></td><td><input type="checkbox" checked={!!(p.emailTypes || {})[t]} disabled={!p.emailEnabled} onChange={setEm(t)} /></td></tr>)}
      </tbody></table>
      <div style={{ marginTop: 12 }}><button className="btn sm" onClick={save}>Save</button> <span className="muted">{msg}</span></div>
    </section>
  );
}

export function TvDisplays({ agency }) {
  const [list, setList] = useState(null); const [name, setName] = useState(''); const [shown, setShown] = useState(null); const [copied, setCopied] = useState(''); const [err, setErr] = useState('');
  const load = useCallback(async () => { const r = await api('/api/tv-displays'); if (r.ok) setList(r.displays || []); }, []);
  useEffect(() => { load(); }, [load]);
  const url = (key) => `${window.location.origin}/tv?key=${encodeURIComponent(key)}&agency=${encodeURIComponent(agency?.id || '')}`;
  async function add() { if (!name.trim()) return setErr('Give the display a name'); const r = await api('/api/tv-displays', { method: 'POST', body: { name } }); if (r.ok) { setShown({ name, key: r.key }); setName(''); setErr(''); load(); } else setErr(r.msg || 'Failed'); }
  async function reset(d) { if (!window.confirm(`Reset the key for "${d.name}"? The TV stops working until you enter the new link.`)) return; const r = await api(`/api/tv-displays/${d.id}/reset`, { method: 'POST' }); if (r.ok) { setShown({ name: d.name, key: r.key }); load(); } else setErr(r.msg || 'Failed'); }
  async function del(d) { if (!window.confirm(`Remove "${d.name}"?`)) return; await api('/api/tv-displays/' + d.id, { method: 'DELETE' }); load(); }
  return (
    <section className="card">
      <h2>TV displays</h2><p className="muted" style={{ marginTop: 0 }}>Each TV gets its own link. The link is shown only once, right after you create or reset it.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><input className="f" style={{ maxWidth: 280 }} placeholder="Name (e.g. Dispatch wall)" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn sm" onClick={add}>Add display</button></div>
      {err && <div className="err">{err}</div>}
      {list === null ? <div className="muted">Loading…</div> : !list.length ? <div className="empty">No TV displays yet.</div> : (
        <table className="tbl"><thead><tr><th>Name</th><th>Last seen</th><th /></tr></thead><tbody>{list.map((d) => <tr key={d.id}><td>{d.name}</td><td>{d.last_seen ? new Date(d.last_seen).toLocaleString() : 'Never'}</td><td className="right"><button className="ghost" onClick={() => reset(d)}>Reset key</button><button className="ghost danger" onClick={() => del(d)}>Remove</button></td></tr>)}</tbody></table>
      )}
      {shown && (
        <Modal title={'Link for ' + shown.name} onClose={() => setShown(null)} wide>
          <p>Open this on the TV's browser. It will not be shown again.</p>
          <input className="f" readOnly value={url(shown.key)} onFocus={(e) => e.target.select()} />
          <div className="modal-f"><button className="ghost" onClick={async () => { const ok = await copyText(url(shown.key)); setCopied(ok ? 'ok' : 'fail'); setTimeout(() => setCopied(''), 2500); }}>{copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Press Ctrl+C to copy' : 'Copy link'}</button><button className="btn sm" onClick={() => setShown(null)}>Done</button></div>
        </Modal>
      )}
    </section>
  );
}

export function Email() {
  const [s, setS] = useState(null); const [pass, setPass] = useState(''); const [to, setTo] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/admin/smtp').then((r) => r.ok && setS(r.smtp)); }, []);
  if (!s) return <div className="muted">Loading…</div>;
  const set = (k) => (e) => setS({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function save() { const body = { ...s }; delete body.hasPass; if (pass) body.pass = pass; else delete body.pass; const r = await api('/api/admin/smtp', { method: 'POST', body }); setMsg(r.msg || (r.ok ? 'Saved' : 'Failed')); if (r.ok) { setPass(''); setS({ ...s, hasPass: s.hasPass || !!pass }); } }
  async function test() { const r = await api('/api/admin/smtp/test', { method: 'POST', body: { to } }); setMsg(r.msg || ''); }
  return (
    <section className="card">
      <h2>Email (SMTP)</h2><p className="muted" style={{ marginTop: 0 }}>Used for notification emails and address verification. The password is stored on the server and never shown.</p>
      <div className="form-grid">
        <label>Host<input className="f" value={s.host || ''} onChange={set('host')} /></label>
        <label>Port<input className="f" type="number" value={s.port || 587} onChange={set('port')} /></label>
        <label>Username<input className="f" value={s.user || ''} onChange={set('user')} autoComplete="off" /></label>
        <label>Password {s.hasPass ? <small className="muted">(saved)</small> : null}<input className="f" type="password" autoComplete="new-password" placeholder={s.hasPass ? 'Leave blank to keep' : ''} value={pass} onChange={(e) => setPass(e.target.value)} /></label>
        <label>From address<input className="f" value={s.from || ''} onChange={set('from')} /></label>
        <label>From name<input className="f" value={s.fromName || ''} onChange={set('fromName')} /></label>
        <label className="inl"><input type="checkbox" checked={!!s.secure} onChange={set('secure')} /> Use SSL (port 465)</label>
        <label className="inl"><input type="checkbox" checked={!!s.enabled} onChange={set('enabled')} /> Email enabled</label>
      </div>
      <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><button className="btn sm" onClick={save}>Save</button><input className="f" style={{ maxWidth: 260 }} placeholder="Send a test to…" value={to} onChange={(e) => setTo(e.target.value)} /><button className="ghost" onClick={test}>Send test</button><span className="muted">{msg}</span></div>
    </section>
  );
}
