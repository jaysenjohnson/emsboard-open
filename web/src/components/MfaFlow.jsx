import { useState } from 'react';
import { api } from '../api.js';
import { CodeInput, MethodSetup, RecoveryCodes, setTrust } from './MfaParts.jsx';

// Second half of signing in. `data` is the server's answer to the password: either 'setup' (first time) or 'required' (enter a code).
export default function MfaFlow({ data, username, onDone, onBack }) {
  const [codes, setCodes] = useState(null); const [done, setDone] = useState(null);
  const [code, setCode] = useState(''); const [trust, setTrustBox] = useState(false); const [recovery, setRecovery] = useState(false);
  const [err, setErr] = useState(data.note || ''); const [info, setInfo] = useState(data.sent ? 'We emailed you a code.' : ''); const [busy, setBusy] = useState(false);
  const ch = data.challenge;
  const finish = (r) => { if (r.trustToken) setTrust(username, r.trustToken); onDone(r); };
  const restart = (m) => onBack(m || 'Your sign-in timed out. Please sign in again.');

  if (codes) return <div className="mfa-card"><RecoveryCodes codes={codes} onDone={() => finish(done)} label="Continue to EMSBoard" /></div>;

  if (data.mfa === 'setup') return (
    <div className="mfa-card">
      <h1>Secure your account</h1>
      <p className="lg-sub">Everyone signs in with a password and a code. Pick how you want to get your code.</p>
      <MethodSetup emailOk={data.emailOk} email={data.email} trustDays={data.trustDays}
        begin={(method) => api('/api/mfa/setup/begin', { method: 'POST', body: { challenge: ch, method } })}
        confirm={(c, t) => api('/api/mfa/setup/confirm', { method: 'POST', body: { challenge: ch, code: c, trust: t } })}
        onConfirmed={(r) => { setDone(r); setCodes(r.recoveryCodes || []); }} onRestart={restart} onCancel={() => onBack('')} />
    </div>
  );

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api('/api/login/mfa', { method: 'POST', body: { challenge: ch, code, trust } });
      if (r.ok && r.token) return finish(r);
      if (r.restart) return restart(r.msg);
      setErr(r.msg || 'That code is not right');
    } catch (x) { setErr(x.message); }
    setBusy(false);
  }
  async function resend() { setErr(''); setInfo(''); const r = await api('/api/login/mfa/resend', { method: 'POST', body: { challenge: ch } }); if (r.restart) return restart(r.msg); r.ok ? setInfo('A new code is on its way.') : setErr(r.msg || 'Could not send'); }
  const email = data.method === 'email';
  return (
    <form onSubmit={submit} className="mfa-card">
      <h1>{recovery ? 'Use a recovery code' : 'Enter your code'}</h1>
      <p className="lg-sub">{recovery ? 'Type one of the recovery codes you saved. Each works once.' : email ? 'We emailed a 6-digit code to ' + data.email + '.' : 'Open your authenticator app and enter the 6-digit code for EMSBoard.'}</p>
      {recovery
        ? <input className="f mfa-code" autoFocus autoCapitalize="none" autoComplete="off" placeholder="abcde-fghjk" value={code} onChange={(e) => setCode(e.target.value.slice(0, 14))} />
        : <CodeInput value={code} onChange={setCode} autoFocus />}
      {data.trustDays > 0 && !recovery && <label className="inl"><input type="checkbox" checked={trust} onChange={(e) => setTrustBox(e.target.checked)} /> Don't ask again on this device for {data.trustDays} days</label>}
      {info && <div className="muted small">{info}</div>}
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy || !code.trim()}>{busy ? 'Checking…' : 'Verify'}</button>
      <div className="mfa-links">
        {email && !recovery && <button type="button" className="linkish" onClick={resend}>Send a new code</button>}
        <button type="button" className="linkish" onClick={() => { setRecovery(!recovery); setCode(''); setErr(''); }}>{recovery ? 'Use a code instead' : 'Use a recovery code'}</button>
        <button type="button" className="linkish" onClick={() => onBack('')}>Back to sign in</button>
      </div>
    </form>
  );
}
