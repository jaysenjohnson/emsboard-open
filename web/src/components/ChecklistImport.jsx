import { useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import { ACCEPT, SAMPLE_CSV, parseText, readChecklistFile } from '../lib/checklistParse.js';

const SECTIONS = [['VEHICLE', 'Vehicle'], ['EQUIPMENT', 'Equipment'], ['SUPPLY', 'Supplies']];
const key = (sec, name) => sec + '|' + name.trim().toLowerCase();

// Bring in a checklist from a file or pasted text, look it over, then add it to the list or replace the list.
// type is '' for the default list, or a unit type code. existing is the current list for that scope (including items that are turned off).
export default function ChecklistImport({ type, typeLabel, existing, onClose, onDone }) {
  const [rows, setRows] = useState(null); const [text, setText] = useState(''); const [fallback, setFallback] = useState('VEHICLE');
  const [mode, setMode] = useState('add'); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [fileName, setFileName] = useState('');
  const fileRef = useRef(null);
  const have = useMemo(() => { const m = new Map(); (existing || []).forEach((i) => m.set(key(i.section, i.name), i)); return m; }, [existing]);
  const load = (list) => setRows(list.map((r, n) => ({ ...r, id: n, on: true })));
  async function pickFile(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    setErr(''); setBusy(true); setFileName(f.name);
    try { load(await readChecklistFile(f, fallback)); } catch (x) { setErr(x.message || 'Could not read that file'); }
    setBusy(false);
  }
  function readPasted() { setErr(''); const r = parseText(text, fallback); if (!r.length) return setErr('No items found. Put one item per line.'); setFileName(''); load(r); }
  const set = (id, patch) => setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const chosen = (rows || []).filter((r) => r.on && r.name.trim());
  const stat = (r) => { const h = have.get(key(r.section, r.name)); return !h ? 'new' : h.active ? 'there' : 'off'; };
  const counts = useMemo(() => {
    const c = { new: 0, there: 0, off: 0 }; chosen.forEach((r) => { c[stat(r)]++; });
    const keep = new Set(chosen.map((r) => key(r.section, r.name))); const willOff = (existing || []).filter((i) => i.active && !keep.has(key(i.section, i.name))).length;
    return { ...c, willOff };
  }, [rows]); // eslint-disable-line
  async function apply() {
    setBusy(true); setErr('');
    const r = await api('/api/fleet-checks/import', { method: 'POST', body: { type, mode, items: chosen.map((x) => ({ section: x.section, name: x.name })) } });
    setBusy(false);
    if (r.ok) onDone(r); else setErr(r.msg || 'Could not import');
  }
  function sample() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([SAMPLE_CSV], { type: 'text/csv' })); a.download = 'checklist-sample.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

  return (
    <Modal title={'Import checklist: ' + typeLabel} onClose={onClose} wide>
      {!rows ? (
        <>
          <p className="muted small" style={{ margin: 0 }}>Upload your own checklist or paste it. You will see exactly what will change before anything is saved.</p>
          <div className="ci-pick">
            <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={pickFile} />
            <button className="btn" onClick={() => fileRef.current && fileRef.current.click()} disabled={busy}>{busy ? 'Reading…' : 'Choose a file'}</button>
            <span className="muted small">Excel (.xlsx), CSV, Word (.docx), PDF or text</span>
          </div>
          <div className="muted small">Or paste a list, one item per line. A line that says Vehicle, Equipment or Supplies starts that section.</div>
          <textarea className="f ci-text" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Vehicle\nLights and signals\nBrakes\nEquipment\nMonitor / Defib\nSupplies\nGloves'} />
          <label className="ci-fb">Items with no heading go under
            <select className="f" value={fallback} onChange={(e) => setFallback(e.target.value)}>{SECTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          {err && <div className="err">{err}</div>}
          <div className="modal-f">
            <button className="ghost" style={{ marginRight: 'auto' }} onClick={sample}>Download a sample CSV</button>
            <button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={readPasted} disabled={!text.trim() || busy}>Read pasted list</button>
          </div>
        </>
      ) : (
        <>
          <p className="muted small" style={{ margin: 0 }}>{fileName ? <b>{fileName}</b> : 'Pasted list'}: {rows.length} item{rows.length === 1 ? '' : 's'} found. Untick anything that is not an item, fix names, and change sections if needed.</p>
          <div className="ci-list">
            {rows.map((r) => {
              const st = stat(r);
              return (
                <div className={'ci-row' + (r.on ? '' : ' skip')} key={r.id}>
                  <input type="checkbox" checked={r.on} aria-label={'Include ' + r.name} onChange={(e) => set(r.id, { on: e.target.checked })} />
                  <input className="f ci-name" maxLength={60} value={r.name} onChange={(e) => set(r.id, { name: e.target.value })} />
                  <select className="f ci-sec" value={r.section} onChange={(e) => set(r.id, { section: e.target.value, guess: false })} aria-label="Section">{SECTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  <span className={'ci-tag ' + st}>{st === 'new' ? 'New' : st === 'there' ? 'On the list' : 'Turned off'}</span>
                  {(r.guess || r.note) && <span className="ci-hint">{r.note || 'Section guessed. Check it.'}</span>}
                </div>
              );
            })}
          </div>
          <div className="ci-mode" role="radiogroup" aria-label="What to do with the current list">
            <label className={mode === 'add' ? 'on' : ''}><input type="radio" name="cim" checked={mode === 'add'} onChange={() => setMode('add')} /><span><b>Add to the current list</b><small>{counts.new} new item{counts.new === 1 ? '' : 's'} added{counts.off ? ', ' + counts.off + ' turned back on' : ''}. {counts.there} already there. Nothing is removed.</small></span></label>
            <label className={mode === 'replace' ? 'on' : ''}><input type="radio" name="cim" checked={mode === 'replace'} onChange={() => setMode('replace')} /><span><b>Replace the current list</b><small>The file becomes the list, in its order. {counts.willOff} current item{counts.willOff === 1 ? '' : 's'} not in the file will be turned off (past checks keep them).</small></span></label>
          </div>
          <p className="muted small" style={{ margin: 0 }}>{type ? 'This only changes the list for ' + typeLabel + ' units.' : 'This changes the default list, which every unit type without its own list uses.'}</p>
          {err && <div className="err">{err}</div>}
          <div className="modal-f">
            <button className="ghost" style={{ marginRight: 'auto' }} onClick={() => { setRows(null); setErr(''); }}>Back</button>
            <button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={apply} disabled={busy || !chosen.length}>{busy ? 'Saving…' : mode === 'replace' ? 'Replace list with ' + chosen.length : 'Add ' + counts.new + ' new'}</button>
          </div>
        </>
      )}
    </Modal>
  );
}
