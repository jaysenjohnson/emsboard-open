import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';

export default function Links({ manage }) {
  const [links, setLinks] = useState(null); const [f, setF] = useState({ name: '', url: '', note: '' }); const [editIdx, setEdit] = useState(null); const [err, setErr] = useState('');
  const load = useCallback(async () => { const l = await api('/api/training-links'); if (l.ok) setLinks(l.links || []); }, []);
  useEffect(() => { load(); }, [load]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const reset = () => { setF({ name: '', url: '', note: '' }); setEdit(null); setErr(''); };
  async function save() {
    if (!f.name.trim() || !f.url.trim()) return setErr('Enter a name and a link');
    const r = await api('/api/training-links' + (editIdx != null ? '?i=' + editIdx : ''), { method: editIdx != null ? 'PUT' : 'POST', body: f });
    if (r.ok) { reset(); load(); } else setErr(r.msg || 'Could not save');
  }
  async function del(i) { if (!window.confirm('Remove this link?')) return; const r = await api('/api/training-links?i=' + i, { method: 'DELETE' }); if (!r.ok) setErr(r.msg || 'Could not delete'); load(); }
  const startEdit = (l, i) => { setEdit(i); setF({ name: l.name, url: l.url, note: l.note || '' }); setErr(''); };
  return (
    <section className="card">
      <h2>CPR and CE links</h2>
      {links === null ? <div className="muted">Loading…</div> : links.length ? links.map((l, i) => (
        <div className="linkrow" key={i}>
          <a className="linkcard" href={l.url} target="_blank" rel="noopener noreferrer"><b>{l.name}</b><span>→</span>{l.note ? <small className="muted">{l.note}</small> : null}</a>
          {manage && <><button className="ghost" onClick={() => startEdit(l, i)} aria-label="Edit">✎</button><button className="ghost danger" onClick={() => del(i)} aria-label="Remove">✕</button></>}
        </div>
      )) : <div className="empty">No links yet.</div>}
      {manage && (
        <div className="link-form">
          <div className="muted small">{editIdx != null ? 'Edit link' : 'Add a link'}</div>
          <div className="stackf"><input className="f" placeholder="Name" value={f.name} onChange={set('name')} /><input className="f" placeholder="https://…" value={f.url} onChange={set('url')} /><input className="f" placeholder="Note (optional)" value={f.note} onChange={set('note')} /></div>
          {err && <div className="err">{err}</div>}
          <div><button className="btn sm" onClick={save}>{editIdx != null ? 'Save changes' : 'Add link'}</button> {editIdx != null && <button className="ghost" onClick={reset}>Cancel</button>}</div>
        </div>
      )}
    </section>
  );
}
