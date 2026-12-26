import { useState } from 'react';
import { COPYRIGHT_LINE } from '../components/About.jsx';

export default function RequestAccess() {
  const [f, setF] = useState({ agencyName: '', city: '', contactName: '', email: '', phone: '', crewSize: '', plan: 'starter', notes: '' });
  const [msg, setMsg] = useState(''); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function send(e) {
    e.preventDefault(); setBusy(true); setMsg('');
    try { const r = await fetch('/api/access-requests', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) }); const d = await r.json(); setOk(!!d.ok); setMsg(d.msg || (d.ok ? 'Request received' : 'Failed')); }
    catch { setOk(false); setMsg('Could not reach the server. Try again.'); }
    setBusy(false);
  }
  return (
    <div className="login">
      <aside className="lg-brand">
        <div className="lg-glow" />
        <img className="lg-logo" src="/emsboard-logo.png" alt="EMSBoard: Seconds matter. So do crews." style={{ width: 'min(300px,60%)' }} />
        <p className="ra-lead">Dispatch, shifts, messages and operations for EMS agencies.</p>
        <div className="ra-plans">
          <div><b>Starter</b><strong>$149<small>/mo</small></strong><span>$1,490/yr · up to 50 users</span><span>Board, shifts, messages, notifications, fleet</span></div>
          <div><b>Pro</b><strong>$249<small>/mo</small></strong><span>$2,490/yr · 51 to 150 users</span><span>Everything in Starter, priority support</span></div>
        </div>
      </aside>
      <main className="lg-main">
        {ok ? <div className="ra-form"><h1>Thank you</h1><p className="lg-sub" style={{ margin: 0 }}>{msg}</p><div className="ra-actions"><a href="/">Back to sign in</a></div></div> : (
        <form className="ra-form" onSubmit={send}>
            <h1>Request access</h1>
            <p className="lg-sub">Manual approval, 30-day pilot, no card up front.</p>
            <div className="form-grid">
              <label>Agency name<input className="f" required value={f.agencyName} onChange={set('agencyName')} /></label>
              <label>City<input className="f" value={f.city} onChange={set('city')} /></label>
              <label>Contact name<input className="f" required value={f.contactName} onChange={set('contactName')} /></label>
              <label>Email<input className="f" type="email" required value={f.email} onChange={set('email')} /></label>
              <label>Phone<input className="f" type="tel" value={f.phone} onChange={set('phone')} /></label>
              <label>Approximate crew size<input className="f" type="number" min="1" value={f.crewSize} onChange={set('crewSize')} /></label>
              <label>Plan<select className="f" value={f.plan} onChange={set('plan')}><option value="starter">Starter $149/mo, up to 50</option><option value="pro">Pro $249/mo, 51 to 150</option></select></label>
              <label style={{ gridColumn: '1 / -1' }}>Notes<textarea className="f" rows={3} value={f.notes} onChange={set('notes')} /></label>
            </div>
            {msg && <div className="err">{msg}</div>}
            <div className="ra-actions"><button className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button><a href="/">Back to sign in</a></div>
          </form>
        )}
        <div className="lg-foot muted small">{COPYRIGHT_LINE}</div>
      </main>
    </div>
  );
}
