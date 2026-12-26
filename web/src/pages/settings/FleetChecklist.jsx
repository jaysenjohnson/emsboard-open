import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { FLEET_TYPES, fleetTypeLabel } from '../../fleetTypes.js';
import ChecklistImport from '../../components/ChecklistImport.jsx';

const SECTIONS = [['VEHICLE', 'Vehicle'], ['EQUIPMENT', 'Equipment'], ['SUPPLY', 'Supplies']];

export default function FleetChecklist() {
  const [type, setType] = useState(''); const [data, setData] = useState(null); const [msg, setMsg] = useState(''); const [note, setNote] = useState('');
  const [add, setAdd] = useState({}); const [edit, setEdit] = useState(null); const [imp, setImp] = useState(false);
  const load = useCallback(async () => { const r = await api('/api/fleet-checks/items?type=' + encodeURIComponent(type)); if (r.ok) setData(r); else setMsg(r.msg || 'Could not load'); }, [type]);
  useEffect(() => { setData(null); setEdit(null); setAdd({}); load(); }, [load]);
  const act = async (p) => { const r = await p; setMsg(r.ok ? '' : r.msg || 'Failed'); if (r.ok) setNote(''); load(); return r; };
  const label = type ? fleetTypeLabel(type) : 'All units';
  const editable = !type || (data && data.custom);
  const q = (path, opt) => api(path, opt);
  return (
    <section className="card" style={{ maxWidth: 720 }}>
      <h2>Daily fleet check</h2>
      <p className="muted small">Every crew member does this check from the Fleet page. Change what is on it here, or import your own list. Items you turn off stay in past checks but stop showing on the form.</p>
      <div className="fcs-bar">
        <label className="fcs-type">Checklist for
          <select className="f" value={type} onChange={(e) => { setType(e.target.value); setMsg(''); setNote(''); }}>
            <option value="">All units (default list)</option>
            {FLEET_TYPES.map(([v, l]) => <option key={v} value={v}>{l} units{data && data.customTypes.includes(v) ? ' (own list)' : ''}</option>)}
          </select>
        </label>
        <div className="fcs-bar-a">
          <button className="ghost" onClick={() => setImp(true)} disabled={!data}>Import from file</button>
          {type && data && data.custom && <button className="ghost danger" onClick={() => { if (window.confirm('Go back to the default list for ' + label + ' units? Past checks are kept.')) act(q('/api/fleet-checks/types/' + type, { method: 'DELETE' })); }}>Use the default list</button>}
        </div>
      </div>
      {note && <div className="note">{note}</div>}
      {msg && <div className="err">{msg}</div>}
      {!data ? <div className="muted">Loading…</div> : (
        <>
          {type && !data.custom && (
            <div className="fcs-info">
              <div><b>{label} units use the default list.</b> <span className="muted small">Create a list for this type if it needs different items, for example a wheelchair van with no monitor or defibrillator.</span></div>
              <button className="btn sm" onClick={() => act(q('/api/fleet-checks/types/' + type + '/customize', { method: 'POST' }))}>Create a list for {label}</button>
            </div>
          )}
          {type && !data.custom && <div className="muted small" style={{ margin: '6px 0 2px' }}>Default list ({data.items.filter((i) => i.active).length} items). Switch the picker to "All units" to change it.</div>}
          {SECTIONS.map(([sec, name]) => {
            const list = data.items.filter((i) => i.section === sec);
            return (
              <div key={sec} className="fcs-sec">
                <div className="fc-h">{name}</div>
                {list.map((i, n) => (
                  <div className={'fcs-row' + (i.active ? '' : ' off')} key={i.id}>
                    {editable && edit && edit.id === i.id
                      ? <input className="f" autoFocus value={edit.name} maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') act(q('/api/fleet-checks/items/' + i.id, { method: 'PUT', body: { name: edit.name } })).then((r) => r.ok && setEdit(null)); if (e.key === 'Escape') setEdit(null); }} />
                      : <span className="fcs-n">{i.name}{!i.active && <span className="muted small"> (off)</span>}</span>}
                    {editable && (
                      <div className="fcs-a">
                        <button className="ghost sm" disabled={n === 0} aria-label="Move up" onClick={() => act(q('/api/fleet-checks/items/' + i.id, { method: 'PUT', body: { move: 'up' } }))}>↑</button>
                        <button className="ghost sm" disabled={n === list.length - 1} aria-label="Move down" onClick={() => act(q('/api/fleet-checks/items/' + i.id, { method: 'PUT', body: { move: 'down' } }))}>↓</button>
                        <button className="ghost sm" onClick={() => setEdit(edit && edit.id === i.id ? null : { id: i.id, name: i.name })}>{edit && edit.id === i.id ? 'Cancel' : 'Rename'}</button>
                        <button className="ghost sm" onClick={() => act(q('/api/fleet-checks/items/' + i.id, { method: 'PUT', body: { active: !i.active } }))}>{i.active ? 'Turn off' : 'Turn on'}</button>
                        <button className="ghost sm danger" onClick={() => { if (window.confirm('Remove "' + i.name + '" from the checklist?')) act(q('/api/fleet-checks/items/' + i.id, { method: 'DELETE' })); }}>Remove</button>
                      </div>
                    )}
                  </div>
                ))}
                {editable && (
                  <form className="fcs-add" onSubmit={(e) => { e.preventDefault(); if (!(add[sec] || '').trim()) return; act(q('/api/fleet-checks/items', { method: 'POST', body: { section: sec, name: add[sec], type } })).then((r) => r.ok && setAdd({ ...add, [sec]: '' })); }}>
                    <input className="f" placeholder={'Add to ' + name.toLowerCase()} maxLength={60} value={add[sec] || ''} onChange={(e) => setAdd({ ...add, [sec]: e.target.value })} /><button className="ghost" disabled={!(add[sec] || '').trim()}>Add</button>
                  </form>
                )}
              </div>
            );
          })}
        </>
      )}
      {imp && data && <ChecklistImport type={type} typeLabel={label} existing={data.custom || !type ? data.items : []} onClose={() => setImp(false)}
        onDone={(r) => { setImp(false); setNote('Imported: ' + r.added + ' added, ' + r.kept + ' already there' + (r.turnedOff ? ', ' + r.turnedOff + ' turned off' : '') + '.'); load(); }} />}
    </section>
  );
}
