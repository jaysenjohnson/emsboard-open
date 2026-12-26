import { useEffect, useState } from 'react';
import { api } from '../../api.js';

function CertList({ canEdit }) {
  const [kinds, setKinds] = useState(null); const [name, setName] = useState(''); const [msg, setMsg] = useState('');
  const load = () => api('/api/training/cert-kinds').then((r) => r.ok && setKinds(r.kinds || []));
  useEffect(() => { load(); }, []);
  async function add(e) { e.preventDefault(); setMsg(''); const r = await api('/api/training/cert-kinds', { method: 'POST', body: { name } }); if (r.ok) { setName(''); load(); } else setMsg(r.msg || 'Could not add'); }
  async function remove(k) { if (!window.confirm('Remove "' + k.name + '" from the list? Certifications people already saved are not changed.')) return; await api('/api/training/cert-kinds/' + k.id, { method: 'DELETE' }); load(); }
  return (
    <section className="card" style={{ maxWidth: 520, marginTop: 12 }}>
      <h2>Certification list</h2>
      <p className="muted" style={{ marginTop: 0 }}>The choices in the Certification drop-down when someone adds a certification.</p>
      {canEdit && <form onSubmit={add} style={{ display: 'flex', gap: 8, marginBottom: 10 }}><input className="f" placeholder="Add a certification" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /><button className="btn sm" disabled={!name.trim()}>Add</button></form>}
      {msg && <div className="err">{msg}</div>}
      {kinds === null ? <div className="muted">Loading…</div> : kinds.length ? (
        <div className="kind-list">{kinds.map((k) => <span key={k.id} className="kind-chip">{k.name}{canEdit && <button type="button" onClick={() => remove(k)} aria-label={'Remove ' + k.name}>✕</button>}</span>)}</div>
      ) : <div className="empty">The list is empty</div>}
    </section>
  );
}

export default function TrainingSettings({ canEdit }) {
  const [days, setDays] = useState(null); const [saved, setSaved] = useState(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/training/settings').then((r) => { if (r.ok) { setDays(String(r.settings.certWarnDays)); setSaved(r.settings.certWarnDays); } }); }, []);
  async function save() {
    setMsg(''); const r = await api('/api/training/settings', { method: 'PUT', body: { certWarnDays: Number(days) } });
    if (r.ok) { setSaved(r.settings.certWarnDays); setMsg('Saved'); } else setMsg(r.msg || 'Could not save');
  }
  if (days === null) return <div className="muted">Loading…</div>;
  return (
    <>
    <section className="card" style={{ maxWidth: 520 }}>
      <h2>Certification warnings</h2>
      <p className="muted" style={{ marginTop: 0 }}>A certification shows as "expiring" on the Training page this many days before it expires.</p>
      <label className="muted small" style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 220 }}>Days before expiry
        <input className="f" type="number" min="1" max="365" value={days} disabled={!canEdit} onChange={(e) => setDays(e.target.value)} /></label>
      {canEdit && <div style={{ marginTop: 12 }}><button className="btn sm" disabled={String(saved) === String(days)} onClick={save}>Save</button> <span className="muted">{msg}</span></div>}
    </section>
    <CertList canEdit={canEdit} />
    </>
  );
}
