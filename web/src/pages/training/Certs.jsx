import { useEffect, useMemo, useRef, useState } from 'react';
import { api, apiForm } from '../../api.js';
import Modal from '../../components/Modal.jsx';
import Files from './Files.jsx';
import { certState, fmtDate, fmtSize } from '../../lib/training.js';
import DateInput from '../../components/DateInput.jsx';

function CertDialog({ cert, people, manage, me, onClose, onSaved }) {
  const [f, setF] = useState(cert ? { userId: cert.userId, kind: cert.kind, name: cert.name, number: cert.number, issued: cert.issued, expires: cert.expires, notes: cert.notes } : { userId: me.id, kind: '', name: '', number: '', issued: '', expires: '', notes: '' });
  const [id, setId] = useState(cert ? cert.id : null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [kinds, setKinds] = useState([]); const [queued, setQueued] = useState([]); const pick = useRef(null);
  useEffect(() => { api('/api/training/cert-kinds').then((r) => r.ok && setKinds(r.kinds || [])); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function save() {
    if (!f.kind.trim()) return setMsg('Choose the certification');
    setBusy(true); setMsg('');
    const r = id ? await api('/api/training/certs/' + id, { method: 'PUT', body: f }) : await api('/api/training/certs', { method: 'POST', body: f });
    setBusy(false);
    if (!r.ok) return setMsg(r.msg || 'Could not save');
    if (!id && queued.length) {
      for (const file of queued) {
        const form = new FormData(); form.append('ownerType', 'cert'); form.append('ownerId', String(r.cert.id)); form.append('file', file);
        const u = await apiForm('/api/training/files', form);
        if (!u.ok) { onSaved(); setId(r.cert.id); setQueued([]); return setMsg('Saved, but "' + file.name + '" could not be attached: ' + (u.msg || 'upload failed') + '. You can try again below.'); }
      }
    }
    onSaved(); onClose();
  }
  return (
    <Modal title={id ? 'Certification' : 'Add a certification'} onClose={onClose}>
      <div className="form-grid two">
        {manage && <label>Person<select className="f" value={f.userId} onChange={set('userId')} disabled={!!id}>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        <label>Certification<select className="f" value={f.kind} onChange={set('kind')}><option value="">Choose…</option>{[...kinds.map((k) => k.name), ...(f.kind && !kinds.some((k) => k.name === f.kind) ? [f.kind] : [])].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label>Detail (optional)<input className="f" value={f.name} onChange={set('name')} placeholder="e.g. AHA" /></label>
      </div>
      <div className="form-grid">
        <label>Number (optional)<input className="f" value={f.number} onChange={set('number')} /></label>
        <label>Issued<DateInput className="f" value={f.issued} onChange={set('issued')} /></label>
        <label>Expires<DateInput className="f" value={f.expires} onChange={set('expires')} /></label>
      </div>
      <label>Notes<textarea className="f" rows={2} value={f.notes} onChange={set('notes')} /></label>
      {id ? <Files ownerType="cert" ownerId={String(id)} canWrite label="Card or document" /> : (
        <div className="tr-files">
          <div className="tr-files-h"><b>Card or document</b>
            <input ref={pick} type="file" hidden multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx" onChange={(e) => { setQueued([...queued, ...Array.from(e.target.files)].slice(0, 5)); e.target.value = ''; }} />
            <button type="button" className="ghost sm" onClick={() => pick.current.click()}>+ Attach file</button></div>
          {queued.length ? queued.map((q, i) => (
            <div className="tr-file" key={i}><span>📎 {q.name}</span><span className="muted small">{fmtSize(q.size)}</span><button type="button" className="ghost danger sm" onClick={() => setQueued(queued.filter((_, j) => j !== i))} aria-label={'Remove ' + q.name}>✕</button></div>
          )) : <div className="muted small">Front and back of the card, a scan or a photo. PDF, picture or Word file, up to 10 MB each.</div>}
        </div>
      )}
      {msg && <div className={msg.startsWith('Saved') ? 'muted' : 'err'}>{msg}</div>}
      <div className="modal-f"><button className="ghost" onClick={onClose}>{id && !cert ? 'Done' : 'Cancel'}</button><button className="btn sm" disabled={busy} onClick={save}>{id ? 'Save changes' : 'Save'}</button></div>
    </Modal>
  );
}

export default function Certs({ user, manage, warn, certs, people, reload }) {
  const [dlg, setDlg] = useState(null); const [who, setWho] = useState(''); const [show, setShow] = useState('all'); const [err, setErr] = useState('');
  const rows = useMemo(() => (certs || []).map((c) => ({ ...c, st: certState(c.expires, warn) })).filter((c) => (!who || String(c.userId) === who) && (show === 'all' || (show === 'attention' ? c.st.key === 'expired' || c.st.key === 'soon' : c.st.key === show))), [certs, who, show, warn]);
  async function del(c) { if (!window.confirm('Delete ' + c.kind + (manage ? ' for ' + c.userName : '') + '? Attached files are deleted too.')) return; const r = await api('/api/training/certs/' + c.id, { method: 'DELETE' }); if (r.ok) reload(); else setErr(r.msg || 'Could not delete'); }
  if (!certs) return <div className="muted">Loading…</div>;
  return (
    <>
      <div className="tr-bar">
        {manage && <select className="f sm" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        <select className="f sm" value={show} onChange={(e) => setShow(e.target.value)}><option value="all">All</option><option value="attention">Needs attention</option><option value="expired">Expired</option><option value="soon">Expiring soon</option><option value="ok">Valid</option></select>
        <div className="grow" /><button className="btn sm" onClick={() => setDlg({})}>+ Add certification</button>
      </div>
      {err && <div className="err">{err}</div>}
      <section className="card">
        {!rows.length ? <div className="empty">{certs.length ? 'Nothing matches this filter.' : manage ? 'No certifications recorded yet. Add one, or ask your crew to add their own.' : 'No certifications yet. Add your CPR, ACLS and state certification so expiry dates are tracked.'}</div> : (
          <div className="tbl-wrap"><table className="tbl"><thead><tr>{manage && <th>Person</th>}<th>Certification</th><th>Number</th><th>Expires</th><th>Status</th><th /></tr></thead><tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                {manage && <td><b>{c.userName}</b></td>}
                <td><b>{c.kind}</b>{c.name ? <div className="muted small">{c.name}</div> : null}{c.files.length ? <div className="muted small">📎 {c.files.length} attached</div> : null}</td>
                <td>{c.number || <span className="muted">—</span>}</td>
                <td>{c.expires ? fmtDate(c.expires) : <span className="muted">—</span>}</td>
                <td><span className={'tv-badge ' + (c.st.tone === 'warn' ? 'warnb' : c.st.tone)}>{c.st.label}</span></td>
                <td className="right"><button className="ghost sm" onClick={() => setDlg({ cert: c })}>Open</button> <button className="ghost danger sm" onClick={() => del(c)} aria-label="Delete">✕</button></td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </section>
      {dlg && <CertDialog cert={dlg.cert} people={people} manage={manage} me={user} onClose={() => { setDlg(null); reload(); }} onSaved={reload} />}
    </>
  );
}
