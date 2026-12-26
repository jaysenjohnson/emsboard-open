import { useCallback, useEffect, useRef, useState } from 'react';
import { api, apiForm } from '../../api.js';
import { fmtSize, openFile } from '../../lib/training.js';

// Attached files for a certification or a task book. `ownerId` is the cert id, or "<traineeId>:<book>".
export default function Files({ ownerType, ownerId, canWrite, label = 'Files' }) {
  const [files, setFiles] = useState(null); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const pick = useRef(null);
  const load = useCallback(async () => {
    const r = await api('/api/training/files?ownerType=' + ownerType + '&ownerId=' + encodeURIComponent(ownerId));
    setFiles(r.ok ? r.files : []); if (!r.ok) setMsg(r.msg || '');
  }, [ownerType, ownerId]);
  useEffect(() => { setFiles(null); setMsg(''); load(); }, [load]);
  async function upload(e) {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    setBusy(true); setMsg('');
    const form = new FormData(); form.append('ownerType', ownerType); form.append('ownerId', ownerId); form.append('file', f);
    const r = await apiForm('/api/training/files', form); setBusy(false);
    if (r.ok) load(); else setMsg(r.msg || 'Could not upload');
  }
  async function del(f) { if (!window.confirm('Remove ' + f.name + '?')) return; const r = await api('/api/training/files/' + f.id, { method: 'DELETE' }); if (r.ok) load(); else setMsg(r.msg || 'Could not remove'); }
  const open = async (f) => { try { await openFile(f.id); } catch (x) { setMsg(x.message); } };
  return (
    <div className="tr-files">
      <div className="tr-files-h"><b>{label}</b>{canWrite && <><input ref={pick} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx" onChange={upload} /><button className="ghost sm" disabled={busy} onClick={() => pick.current.click()}>{busy ? 'Uploading…' : '+ Attach a file'}</button></>}</div>
      {files === null ? <div className="muted small">Loading…</div> : files.length ? files.map((f) => (
        <div className="tr-file" key={f.id}><button className="linkish" onClick={() => open(f)}>📎 {f.name}</button><span className="muted small">{fmtSize(f.size)}</span>{canWrite && <button className="ghost danger sm" onClick={() => del(f)} aria-label={'Remove ' + f.name}>✕</button>}</div>
      )) : <div className="muted small">{canWrite ? 'Nothing attached. PDF, picture or Word file, up to 10 MB.' : 'Nothing attached.'}</div>}
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}
