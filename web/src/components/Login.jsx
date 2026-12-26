import { COPYRIGHT_LINE, useAppVersion } from './About.jsx';
import { useState } from 'react';
import { api } from '../api.js';
import MfaFlow from './MfaFlow.jsx';
import ForgotPassword from './ForgotPassword.jsx';
import { getTrust } from './MfaParts.jsx';

export default function Login({ onDone }) {
  const version = useAppVersion();
  const [u, setU] = useState(''); const [p, setP] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [mfa, setMfa] = useState(null); const [forgot, setForgot] = useState(false); const [note, setNote] = useState('');
  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const d = await api('/api/login', { method: 'POST', body: { username: u, password: p, trustToken: getTrust(u) } });
      if (d.ok && d.mfa) setMfa(d); else if (d.ok && d.token) onDone(d); else setErr(d.msg || 'Login failed');
    } catch (x) { setErr(x.message); }
    setBusy(false);
  }
  return (
    <div className="login">
      <aside className="lg-brand">
        <div className="lg-glow" />
        <img className="lg-logo" src="/emsboard-logo.png" alt="EMSBoard: Seconds matter. So do crews." />
        <ul className="lg-points">
          <li><b>Live board</b><span>Calls, units and weather in one view</span></li>
          <li><b>Crews and shifts</b><span>Schedules, trades and open shifts</span></li>
          <li><b>Station displays</b><span>Wall TVs that update on their own</span></li>
        </ul>
      </aside>
      <main className="lg-main">
        {forgot ? <ForgotPassword initial={u} onBack={(m) => { setForgot(false); setNote(m || ''); setP(''); }} /> : mfa ? <MfaFlow data={mfa} username={u} onDone={onDone} onBack={(m) => { setMfa(null); setP(''); setErr(m || ''); }} /> : <form onSubmit={submit}>
          <img className="lg-mini" src="/emsboard-logo.png" alt="EMSBoard" />
          <h1>Welcome back</h1>
          <p className="lg-sub">Sign in to your agency's board.</p>
          {note && <div className="note">{note}</div>}
          <label>Username<input className="f" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} autoFocus /></label>
          <label>Password<input className="f" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></label>
          {err && <div className="err">{err}</div>}
          <button className="btn" disabled={busy || !u || !p}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <div className="lg-alt"><button type="button" className="linkish" onClick={() => { setForgot(true); setErr(''); setNote(''); }}>Forgot password?</button></div>
          <div className="lg-alt">New agency? <a href="/request-access">Request access</a></div>
        </form>}
        <div className="lg-foot muted small">{version ? 'EMSBoard ' + version + ' · ' : ''}{COPYRIGHT_LINE}<br />EMSBoard is a situational-awareness display and does not replace official dispatch, CAD or agency protocols.</div>
      </main>
    </div>
  );
}
