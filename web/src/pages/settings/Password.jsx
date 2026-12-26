import { useState } from 'react';
import { api } from '../../api.js';

export function Password() {
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', again: '' }); const [msg, setMsg] = useState('');
  async function go() {
    if (pw.newPassword !== pw.again) return setMsg('The new passwords do not match');
    const r = await api('/api/change-password', { method: 'POST', body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } });
    setMsg(r.msg || (r.ok ? 'Password changed' : 'Failed')); if (r.ok) setPw({ currentPassword: '', newPassword: '', again: '' });
  }
  return (
    <section className="card" style={{ maxWidth: 440 }}><h2>Change password</h2>
      <div className="p-fields">
        <input className="f" type="password" autoComplete="current-password" placeholder="Current password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
        <input className="f" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
        <input className="f" type="password" autoComplete="new-password" placeholder="New password again" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} />
      </div>
      <div style={{ marginTop: 10 }}><button className="ghost" onClick={go} disabled={!pw.currentPassword || !pw.newPassword}>Change password</button>{msg && <div className="muted" style={{ marginTop: 6 }}>{msg}</div>}</div>
    </section>
  );
}
