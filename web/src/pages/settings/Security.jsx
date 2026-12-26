import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { can } from '../../lib/perm.js';
import { CodeInput, MethodSetup, RecoveryCodes } from '../../components/MfaParts.jsx';

const NAME = { totp: 'Authenticator app', email: 'Email code' };

function Mine() {
  const [st, setSt] = useState(null); const [mode, setMode] = useState(''); const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [info, setInfo] = useState('');
  const [codes, setCodes] = useState(null); const [stage, setStage] = useState('code');
  const load = async () => { const r = await api('/api/mfa/status'); if (r.ok) setSt(r); else setErr(r.msg || 'Could not load'); };
  useEffect(() => { load(); }, []);
  const reset = () => { setMode(''); setCode(''); setErr(''); setStage('code'); };
  async function sendCode() { setErr(''); const r = await api('/api/mfa/stepup/send', { method: 'POST' }); r.ok ? setInfo(r.msg) : setErr(r.msg || 'Could not send'); }
  async function regen(e) { e.preventDefault(); setErr(''); const r = await api('/api/mfa/recovery/regenerate', { method: 'POST', body: { code } }); if (r.ok) { setCodes(r.recoveryCodes); reset(); load(); } else setErr(r.msg || 'Failed'); }
  async function revoke() { const r = await api('/api/mfa/trusted/revoke', { method: 'POST' }); setInfo(r.msg || ''); load(); }
  if (!st) return <section className="card" style={{ maxWidth: 520 }}><h2>Two-step sign-in</h2><div className="muted">{err || 'Loading…'}</div></section>;
  if (codes) return <section className="card" style={{ maxWidth: 520 }}><RecoveryCodes codes={codes} onDone={() => setCodes(null)} label="Done" /></section>;
  const codeBox = (go, label) => (
    <form onSubmit={go} className="mfa-step" style={{ marginTop: 10 }}>
      <p className="muted small">{st.method === 'email' ? 'To make this change, enter a code we email you.' : 'To make this change, enter the current code from your authenticator app, or a recovery code.'}</p>
      <CodeInput value={code} onChange={setCode} autoFocus />
      {st.method === 'email' && <button type="button" className="linkish" onClick={sendCode}>Email me a code</button>}
      {info && <div className="muted small">{info}</div>}{err && <div className="err">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}><button className="btn sm" disabled={code.replace(/[\s-]/g, '').length < 6}>{label}</button><button type="button" className="ghost" onClick={reset}>Cancel</button></div>
    </form>
  );
  return (
    <section className="card" style={{ maxWidth: 520 }}>
      <h2>Two-step sign-in</h2>
      {st.required === false && <p className="muted small"><b>Two-step sign-in is turned off for this site right now.</b> Nobody is asked for a code. Your setup is kept in case it is turned back on.</p>}
      <p className="muted">{st.required === false ? 'Not required at the moment.' : 'Required for everyone.'} You are using: <b>{NAME[st.method] || 'not set up'}</b>{st.method === 'email' ? ' (' + st.email + ')' : ''}.</p>
      <p className="muted small">Recovery codes left: <b>{st.recoveryLeft}</b>. Trusted devices: <b>{st.trustedDevices}</b>{st.trustDays > 0 ? '' : ' (this feature is off)'}.</p>
      {!mode && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="ghost" onClick={() => { setMode('recovery'); setInfo(''); }}>Get new recovery codes</button>
          <button className="ghost" onClick={() => { setMode('switch'); setInfo(''); }}>Change method</button>
          {st.trustedDevices > 0 && <button className="ghost" onClick={revoke}>Forget trusted devices</button>}
        </div>
      )}
      {!mode && info && <div className="muted small" style={{ marginTop: 8 }}>{info}</div>}
      {mode === 'recovery' && codeBox(regen, 'Make new codes')}
      {mode === 'switch' && stage === 'code' && codeBox((e) => { e.preventDefault(); setStage('pick'); setErr(''); }, 'Continue')}
      {mode === 'switch' && stage === 'pick' && (
        <div style={{ marginTop: 10 }}>
          <MethodSetup emailOk={st.emailOk} email={st.email} trustDays={0}
            begin={async (m) => { const r = await api('/api/mfa/switch/begin', { method: 'POST', body: { code, method: m } }); return !r.ok && /code|Too many/i.test(r.msg || '') ? { ...r, restart: true } : r; }}
            confirm={(c) => api('/api/mfa/switch/confirm', { method: 'POST', body: { code: c } })}
            onRestart={(m) => { setStage('code'); setCode(''); setErr(m || ''); }}
            onConfirmed={(r) => { setCodes(r.recoveryCodes); reset(); load(); }} onCancel={reset} />
          <p className="muted small">Changing the method also signs out your trusted devices and replaces your recovery codes.</p>
        </div>
      )}
    </section>
  );
}

function Policy({ canEdit }) {
  const [f, setF] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/security-settings').then((r) => r.ok && setF(r.settings)); }, []);
  if (!f) return null;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() { const r = await api('/api/security-settings', { method: 'POST', body: f }); setMsg(r.msg || (r.ok ? 'Saved' : 'Failed')); }
  const row = (k, label, hint) => <label>{label}<input className="f" type={k === 'issuer' ? 'text' : 'number'} value={f[k]} onChange={set(k)} disabled={!canEdit} /><span className="hint">{hint}</span></label>;
  return (
    <section className="card" style={{ maxWidth: 520, marginTop: 14 }}>
      <h2>Sign-in rules</h2>
      <label className="inl" style={{ marginBottom: 10 }}><input type="checkbox" checked={f.required !== false} onChange={(e) => setF({ ...f, required: e.target.checked })} disabled={!canEdit} /> Require two-step sign-in for everyone</label>
      {f.required === false && <div className="muted small" style={{ marginBottom: 10 }}>While this is off, nobody is asked for a code or to set it up. Anyone with a password can sign in. Turn it back on to require it again.</div>}
      <div className="p-fields">
        {row('trustDays', 'Trust a device for (days)', '0 turns "don\'t ask again" off. Up to 90.')}
        {row('maxAttempts', 'Wrong codes before a lockout', '3 to 10.')}
        {row('lockoutMinutes', 'Lockout length (minutes)', '1 to 120.')}
        {row('emailCodeMinutes', 'Emailed code lasts (minutes)', '5 to 30.')}
        {row('recoveryCodeCount', 'Recovery codes per person', '6 to 16. Applies to newly made sets.')}
        {row('issuer', 'Name shown in authenticator apps', 'Applies to people who set up from now on.')}
      </div>
      <h3 style={{ margin: '16px 0 6px', fontSize: 15 }}>Forgotten passwords</h3>
      <label className="inl" style={{ marginBottom: 6 }}><input type="checkbox" checked={f.resetEnabled !== false} onChange={(e) => setF({ ...f, resetEnabled: e.target.checked })} disabled={!canEdit} /> Let people reset a forgotten password by email</label>
      <div className="muted small" style={{ marginBottom: 10 }}>They get a 6-digit code at the email address on their account. It needs email set up under Settings, Email. Anyone without an email address asks a supervisor or administrator for a reset. A reset never skips two-step sign-in.</div>
      <div className="p-fields">
        {row('resetMinutes', 'Reset code lasts (minutes)', '5 to 60.')}
        {row('resetPerAccountHour', 'Codes one person can ask for per hour', '1 to 10.')}
        {row('resetPerIpHour', 'Requests from one address per hour', '1 to 50.')}
      </div>
      {canEdit ? <div style={{ marginTop: 10 }}><button className="btn sm" onClick={save}>Save</button>{msg && <span className="muted" style={{ marginLeft: 10 }}>{msg}</span>}</div> : <div className="muted small" style={{ marginTop: 8 }}>Only a Site Admin can change these.</div>}
    </section>
  );
}

export function Security({ user }) {
  const [canEdit, setCanEdit] = useState(false);
  useEffect(() => { if (can(user, 'users.manage')) api('/api/security-settings').then((r) => r.ok && setCanEdit(!!r.canEdit)); }, [user]);
  return <><Mine />{can(user, 'users.manage') && <Policy canEdit={canEdit} />}</>;
}
