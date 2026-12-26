import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

// Remembered per browser and per username, so a trusted device can skip the code for a while.
const tk = (u) => 'emsboard_trust_' + String(u || '').trim().toLowerCase();
export const getTrust = (u) => { try { return localStorage.getItem(tk(u)) || ''; } catch { return ''; } };
export const setTrust = (u, t) => { try { t ? localStorage.setItem(tk(u), t) : localStorage.removeItem(tk(u)); } catch {} };

export function CodeInput({ value, onChange, autoFocus }) {
  return <input className="f mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="123456" value={value} autoFocus={autoFocus}
    onChange={(e) => onChange(e.target.value.replace(/[^0-9 ]/g, '').slice(0, 7))} />;
}

// Pick a method, show the QR code (or send the email), then check the first code. Used at first sign-in and when changing method.
export function MethodSetup({ begin, confirm, emailOk, email, trustDays, onConfirmed, onCancel, onRestart }) {
  const [step, setStep] = useState('choose'); const [info, setInfo] = useState(null); const [qr, setQr] = useState('');
  const [code, setCode] = useState(''); const [trust, setTrustBox] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [showKey, setShowKey] = useState(false);
  useEffect(() => { if (info && info.uri) QRCode.toDataURL(info.uri, { margin: 1, width: 220 }).then(setQr).catch(() => setQr('')); }, [info]);
  async function pick(m) {
    setBusy(true); setErr('');
    const r = await begin(m);
    setBusy(false);
    if (!r.ok) { if (r.restart && onRestart) return onRestart(r.msg); return setErr(r.msg || 'Could not start'); }
    setInfo(r); setStep(m); setCode('');
  }
  async function check(e) {
    e.preventDefault(); setBusy(true); setErr('');
    const r = await confirm(code, trust);
    setBusy(false);
    if (r.ok) return onConfirmed(r);
    if (r.restart && onRestart) return onRestart(r.msg);
    setErr(r.msg || 'That code is not right');
  }
  if (step === 'choose') return (
    <div className="mfa-choose">
      <button type="button" className="mfa-opt" onClick={() => pick('totp')} disabled={busy}><b>Authenticator app</b><span>Recommended. Works without email or signal. Use Google Authenticator, Microsoft Authenticator, 1Password, Authy or similar.</span></button>
      {emailOk
        ? <button type="button" className="mfa-opt" onClick={() => pick('email')} disabled={busy}><b>Email code</b><span>We email a 6-digit code to {email} each time you sign in.</span></button>
        : <div className="mfa-opt off"><b>Email code</b><span>Not available. It needs a real email address on your account and email set up on the server.</span></div>}
      {err && <div className="err">{err}</div>}
      {onCancel && <button type="button" className="linkish" onClick={onCancel}>Cancel</button>}
    </div>
  );
  return (
    <form onSubmit={check} className="mfa-step">
      {step === 'totp' ? (
        <>
          <p className="muted small">1. In your authenticator app, add an account and scan this code.</p>
          {qr ? <img className="mfa-qr" src={qr} alt="QR code to scan with your authenticator app" /> : <div className="muted small">Making the code…</div>}
          <button type="button" className="linkish" onClick={() => setShowKey(!showKey)}>{showKey ? 'Hide the key' : "Can't scan? Type a key instead"}</button>
          {showKey && <code className="mfa-key">{String(info.secret).replace(/(.{4})/g, '$1 ').trim()}</code>}
          <p className="muted small">2. Enter the 6-digit code the app shows.</p>
        </>
      ) : <p className="muted small">We sent a 6-digit code to {info.email}. It works once and expires soon.</p>}
      <CodeInput value={code} onChange={setCode} autoFocus />
      {trustDays > 0 && <label className="inl"><input type="checkbox" checked={trust} onChange={(e) => setTrustBox(e.target.checked)} /> Don't ask again on this device for {trustDays} days</label>}
      {err && <div className="err">{err}</div>}
      <button className="btn" disabled={busy || code.replace(/\s/g, '').length !== 6}>{busy ? 'Checking…' : 'Turn on two-step sign-in'}</button>
      <button type="button" className="linkish" onClick={() => { setStep('choose'); setErr(''); }}>Choose a different method</button>
    </form>
  );
}

export function RecoveryCodes({ codes, onDone, label = 'I have saved these' }) {
  const [saved, setSaved] = useState(false); const [note, setNote] = useState('');
  const text = 'EMSBoard recovery codes\nEach works once if you cannot get a code.\n\n' + codes.join('\n') + '\n';
  const copy = async () => { try { await navigator.clipboard.writeText(codes.join('\n')); setNote('Copied'); } catch { setNote('Copy did not work. Select and copy them by hand.'); } };
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = 'emsboard-recovery-codes.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  return (
    <div className="mfa-step">
      <h2 style={{ margin: 0 }}>Save your recovery codes</h2>
      <p className="muted small">If you lose your phone or cannot get a code, each of these signs you in once. Keep them somewhere safe, like a password manager. They will not be shown again.</p>
      <div className="mfa-codes">{codes.map((c) => <code key={c}>{c}</code>)}</div>
      <div style={{ display: 'flex', gap: 8 }}><button type="button" className="ghost" onClick={copy}>Copy</button><button type="button" className="ghost" onClick={download}>Download</button>{note && <span className="muted small" style={{ alignSelf: 'center' }}>{note}</span>}</div>
      <label className="inl"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I have saved my recovery codes</label>
      <button className="btn" disabled={!saved} onClick={onDone}>{label}</button>
    </div>
  );
}
