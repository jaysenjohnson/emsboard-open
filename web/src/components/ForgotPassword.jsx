import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { CodeInput } from './MfaParts.jsx';

// Forgot password. Step 1: ask for a code by email. Step 2: type the code and choose a new password.
// The answer to step 1 is the same whether or not the account exists, so nobody can use it to look up who has an account.
export default function ForgotPassword({ initial = '', onBack }) {
  const [step, setStep] = useState(1); const [ident, setIdent] = useState(initial);
  const [code, setCode] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [show, setShow] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [wait, setWait] = useState(0);
  useEffect(() => { if (wait <= 0) return undefined; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);

  async function send(e) {
    if (e) e.preventDefault(); setBusy(true); setErr('');
    const r = await api('/api/password/forgot', { method: 'POST', body: { identifier: ident.trim() } });
    setBusy(false);
    if (r.ok) { setMsg(r.msg || ''); setStep(2); setWait(30); } else setErr(r.msg || 'Could not send a code');
  }
  async function change(e) {
    e.preventDefault(); setErr('');
    if (pw.length < 8) return setErr('New password must be 8 or more characters');
    if (pw !== pw2) return setErr('The two passwords do not match');
    setBusy(true);
    const r = await api('/api/password/reset', { method: 'POST', body: { identifier: ident.trim(), code: code.replace(/\D/g, ''), newPassword: pw } });
    setBusy(false);
    if (r.ok) onBack(r.msg || 'Password changed. Sign in with your new password.'); else setErr(r.msg || 'Could not change the password');
  }
  const head = <img className="lg-mini" src="/emsboard-logo.png" alt="EMSBoard" />;
  if (step === 1) return (
    <form onSubmit={send}>
      {head}
      <h1>Forgot your password?</h1>
      <p className="lg-sub">Enter your username or email. We will email you a code to choose a new password.</p>
      <label>Username or email<input className="f" autoComplete="username" value={ident} onChange={(e) => setIdent(e.target.value)} autoFocus /></label>
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy || !ident.trim()}>{busy ? 'Sending…' : 'Email me a code'}</button>
      <div className="lg-alt"><button type="button" className="linkish" onClick={() => onBack('')}>Back to sign in</button></div>
      <div className="lg-alt small">No email on your account? Ask your supervisor or administrator to reset your password.</div>
    </form>
  );
  return (
    <form onSubmit={change}>
      {head}
      <h1>Choose a new password</h1>
      <p className="lg-sub">{msg}</p>
      <label>Code from the email<CodeInput value={code} onChange={setCode} autoFocus /></label>
      <label>New password<input className="f" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <label>Type it again<input className="f" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
      <label className="inl"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords</label>
      <div className="muted small">At least 8 characters. After you save, sign in with it (you may be asked for your two-step code as usual).</div>
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy || code.replace(/\D/g, '').length < 6 || !pw || !pw2}>{busy ? 'Saving…' : 'Change password'}</button>
      <div className="lg-alt">
        <button type="button" className="linkish" disabled={wait > 0 || busy} onClick={() => send()}>{wait > 0 ? 'Send a new code in ' + wait + 's' : 'Send a new code'}</button>
        {' · '}<button type="button" className="linkish" onClick={() => onBack('')}>Back to sign in</button>
      </div>
    </form>
  );
}
