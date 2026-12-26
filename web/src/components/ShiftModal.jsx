import { useState } from 'react';
import { api } from '../api.js';
import Modal from './Modal.jsx';
import { splitTime, joinTime, isWC } from '../lib/shifts.js';
import DateInput from './DateInput.jsx';

const GUEST_ROLES = ['EMT Student', 'Paramedic Student', 'Ride-Along'];
const GUEST = 'GUEST';
const blankRow = () => ({ k: Math.random(), userId: '', guest: '', role: '' });
const isEmpty = (r) => !r.userId || (r.userId === GUEST && !r.guest.trim());

// group = existing unit group to edit (or null to add). defaultDate = 'YYYY-MM-DD'
export default function ShiftModal({ group, defaultDate, people, fleet, crewMin = {}, onClose, onSaved }) {
  const editing = !!group;
  const t0 = splitTime(group?.time);
  // How many crew rows a type has: the usual crew (2 on an ambulance, 1 in a wheelchair van), or the agency's crew minimum if that is higher.
  const rowsFor = (t) => (t === 'WHEELCHAIR' ? Math.max(1, crewMin.wheelchair || 0) : Math.max(2, crewMin.ambulance || 0));
  const posOf = (id) => (people.find((p) => String(p.id) === String(id)) || {}).position || '';
  // Older shifts can have a crew name with no linked account. Match the name to the roster so the person still counts as crew.
  const idByName = (name) => { const n = String(name || '').trim().toLowerCase(); const p = n && people.find((x) => (((x.firstName || '') + ' ' + (x.lastName || '')).trim() || x.username).toLowerCase() === n); return p ? String(p.id) : ''; };
  const userIdOf = (m) => (m.userId ? String(m.userId) : (!m.isGuest && idByName(m.crew)) || '');
  const [unit, setUnit] = useState(group?.unit || '');
  const [otherUnit, setOtherUnit] = useState(() => !!group?.unit && !(fleet || []).some((u) => u.unitNumber === group.unit));
  // A wheelchair shift is recognised by its type or its unit name, the same way the rest of the app does.
  const startType = group && isWC(group) ? 'WHEELCHAIR' : 'AMBULANCE';
  const [type, setType] = useState(startType);
  const [date, setDate] = useState(group?.date || defaultDate);
  const [start, setStart] = useState(t0.start); const [end, setEnd] = useState(t0.end);
  const [open, setOpen] = useState(group ? !group.members.length : false);
  const [rows, setRows] = useState(() => group?.members.length
    ? group.members.map((m) => { const id = userIdOf(m); return id
      ? { k: Math.random(), src: m.id, orig: id, userId: id, guest: '', role: posOf(id) || m.crewRole || '' }
      : { k: Math.random(), src: m.id, orig: GUEST, userId: GUEST, guest: m.crew || '', role: m.crewRole || 'Ride-Along' }; })
    : Array.from({ length: rowsFor(startType) }, blankRow));
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const units = (fleet || []).map((u) => u.unitNumber).filter(Boolean);
  const setRow = (k, patch) => setRows((rs) => rs.map((r) => (r.k === k ? { ...r, ...patch } : r)));

  // Changing the type resizes the form to that type's crew size. Rows with someone in them are never dropped.
  function changeType(t) {
    setType(t);
    const n = rowsFor(t);
    setRows((rs) => {
      const out = [...rs];
      while (out.length < n) out.push(blankRow());
      for (let i = out.length - 1; i >= 0 && out.length > n; i--) if (isEmpty(out[i])) out.splice(i, 1);
      return out;
    });
  }
  // The role of someone on the roster always comes from their profile and is not changed here. A guest gets a guest role.
  function pick(k, v) {
    setRow(k, v === GUEST ? { userId: v, role: 'Ride-Along' } : v ? { userId: v, guest: '', role: posOf(v) } : { userId: '', guest: '', role: '' });
  }

  const min = (type === 'WHEELCHAIR' ? crewMin.wheelchair : crewMin.ambulance) || 0;
  const taken = new Set(rows.map((r) => r.userId).filter((v) => v && v !== GUEST));

  async function save() {
    setErr('');
    if (!unit.trim()) return setErr('Choose a unit');
    let crew = [];
    if (!open) {
      if (rows.some((r) => r.userId === GUEST && !r.guest.trim())) return setErr('Type the guest’s name, or remove that row');
      crew = rows.filter((r) => r.userId).map((r) => (r.userId === GUEST ? { crewName: r.guest.trim(), crewRole: r.role } : { userId: +r.userId, crewRole: posOf(r.userId) || r.role }));
      if (!crew.length && !editing) return setErr('Choose at least one crew member, or tick Open shift');
    }
    // Taking everyone off a shift while editing leaves it open.
    const asOpen = open || !crew.length;
    setBusy(true);
    try {
      // People who were on this shift and are no longer on it: the server tells everyone if that leaves the shift open.
      // A person counts as taken off when their row was deleted or someone else was put in it. Guests do not count as crew.
      const removed = editing && !group.draft ? group.members.filter((m) => {
        if (m.isGuest) return false;
        const row = rows.find((r) => r.src === m.id);
        return asOpen || !row || row.userId !== row.orig;
      }).map((m) => ({ id: m.id, name: m.crew })) : [];
      const r = await api('/api/shifts/batch', { method: 'POST', body: { unit: unit.trim(), crew, open: asOpen, time: joinTime(start, end), type, date, ...(editing ? { edit: true, removed } : {}), ...(group?.draft ? { draft: true } : {}) } });
      if (!r.ok) { setErr(r.msg || 'Could not save'); setBusy(false); return; }
      if (editing) await api('/api/shifts/delete-group', { method: 'POST', body: { ids: group.ids, silent: true } });
      onSaved(r.notice || '');
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <Modal title={editing ? 'Edit shift' : 'Add shift'} onClose={onClose}>
      <div className="form-grid">
        <label>Unit
          <select className="f" value={otherUnit ? '__other' : unit} onChange={(e) => { if (e.target.value === '__other') { setOtherUnit(true); setUnit(''); } else { setOtherUnit(false); setUnit(e.target.value); } }}>
            <option value="" disabled>Choose a unit…</option>
            {units.map((u) => <option key={u} value={u}>{u}</option>)}
            <option value="__other">Other (type it)…</option>
          </select>
          {otherUnit && <input className="f" autoFocus value={unit} maxLength={30} onChange={(e) => setUnit(e.target.value)} placeholder="Unit name or number" aria-label="Unit name" style={{ marginTop: 6 }} />}
        </label>
        <label>Type
          <select className="f" value={type} onChange={(e) => changeType(e.target.value)}>
            <option value="AMBULANCE">Ambulance crew</option><option value="WHEELCHAIR">Wheelchair driver</option>
          </select>
        </label>
        <label>Date<DateInput className="f" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Start<input className="f" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label>End<input className="f" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Open shift (no crew yet, people can pick it up)</label>
      {!open && (
        <div className="crew-edit">
          <div className="crew-h">Crew</div>
          {rows.map((r) => (
            <div className={"crew-row" + (r.userId === GUEST ? " has-guest" : "")} key={r.k}>
              <select className="f" value={r.userId} onChange={(e) => pick(r.k, e.target.value)}>
                <option value="" disabled>Choose crew member…</option>
                {people.map((p) => <option key={p.id} value={p.id} disabled={taken.has(String(p.id)) && String(p.id) !== r.userId}>{(p.firstName + ' ' + p.lastName).trim() || p.username}</option>)}
                <option value={GUEST}>Guest (not on roster)</option>
              </select>
              {r.userId === GUEST && <input className="f" placeholder="Guest name" value={r.guest} onChange={(e) => setRow(r.k, { guest: e.target.value })} />}
              {r.userId && r.userId !== GUEST
                ? <select className="f" value={r.role} disabled title="Role comes from the person’s profile"><option value={r.role}>{r.role || 'Not set on profile'}</option></select>
                : <select className="f" value={r.role} disabled={!r.userId} onChange={(e) => setRow(r.k, { role: e.target.value })}>
                  <option value="">{r.userId ? 'Role…' : 'Pick crew first'}</option>
                  {r.userId && GUEST_ROLES.map((p) => <option key={p}>{p}</option>)}
                </select>}
              {(rows.length > 1 || r.userId) && <button className="ghost" type="button" onClick={() => setRows(rows.length > 1 ? rows.filter((x) => x.k !== r.k) : [blankRow()])} aria-label="Remove">✕</button>}
            </div>
          ))}
          <button className="ghost" type="button" onClick={() => setRows([...rows, blankRow()])}>+ Add crew member</button>
          {min > 0 && <div className="hint">A unit stays open until it has {min} crew from your roster (guests do not count). Fewer than that saves as an open shift people can pick up.</div>}
        </div>
      )}
      {err && <div className="err">{err}</div>}
      <div className="modal-f"><button className="ghost" onClick={onClose}>Cancel</button><button className="btn sm" onClick={save} disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add shift'}</button></div>
    </Modal>
  );
}
