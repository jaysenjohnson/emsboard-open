import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { can } from '../lib/perm.js';
import { groupShifts, isWC, isNight, needsText, nowParts, shiftPhase, prettyDate, addDays } from '../lib/shifts.js';
import ShiftModal from '../components/ShiftModal.jsx';
import RequestDialog from '../components/RequestDialog.jsx';
import CopyDayDialog from '../components/CopyDayDialog.jsx';
import DateInput from '../components/DateInput.jsx';

export default function Shifts({ user, agency }) {
  const tz = agency?.timezone || 'America/Los_Angeles';
  const today = nowParts(tz).date;
  const [shifts, setShifts] = useState(null); const [crewMin, setCrewMin] = useState({}); const [people, setPeople] = useState([]); const [fleet, setFleet] = useState([]);
  const [filter, setFilter] = useState('today'); const [pickDate, setPickDate] = useState('');
  const [modal, setModal] = useState(null); const [dlg, setDlg] = useState(null); const [copying, setCopying] = useState(false); const [drafts, setDrafts] = useState([]); const [note, setNote] = useState('');
  const manage = can(user, 'dispatch.manage');

  const load = useCallback(async () => {
    const d = await api('/api/dashboard'); if (d.ok) { setShifts(d.shifts || []); setCrewMin(d.crewMin || {}); }
    if (manage) { const r = await api('/api/shifts/drafts'); if (r.ok) setDrafts(r.shifts || []); }
  }, [manage]);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  useEffect(() => { api('/api/people').then((d) => d.ok && setPeople(d.users)).catch(() => {}); api('/api/fleet-units').then((d) => d.ok && setFleet(d.fleetUnits)).catch(() => {}); }, []);

  const wanted = filter === 'today' ? today : filter === 'tomorrow' ? addDays(today, 1) : filter === 'date' ? pickDate : null;
  const all = useMemo(() => (shifts === null ? null : [...shifts, ...drafts]), [shifts, drafts]);
  const groups = useMemo(() => groupShifts((all || []).filter((s) => !wanted || s.date === wanted)), [all, wanted]);
  const byDate = useMemo(() => { const m = new Map(); for (const g of groups) { if (!m.has(g.date)) m.set(g.date, []); m.get(g.date).push(g); } return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])); }, [groups]);

  async function remove(g) {
    if (!window.confirm(`Delete ${g.unit} ${g.time} on ${g.date}?`)) return;
    await api('/api/shifts/delete-group', { method: 'POST', body: { ids: g.ids, silent: g.draft } }); load();
  }
  async function publish(date, n) {
    if (!window.confirm(`Publish ${n} draft shift${n === 1 ? '' : 's'} for ${prettyDate(date)}?\n\nEveryone on them is told their shift, and open shifts show up for people to pick up.`)) return;
    const r = await api('/api/shifts/publish', { method: 'POST', body: { date } }); setNote(r.msg || ''); load();
  }
  async function discard(date, n) {
    if (!window.confirm(`Discard ${n} draft shift${n === 1 ? '' : 's'} for ${prettyDate(date)}? This cannot be undone.`)) return;
    const r = await api('/api/shifts/discard-drafts', { method: 'POST', body: { date } }); setNote(r.msg || ''); load();
  }
  // Request buttons on each shift: what you can ask for depends on whose shift it is.
  function reqButtons(g) {
    const mine = g.members.find((m) => String(m.userId) === String(user.id));
    const b = (label, pre) => <button key={label} className="ghost" onClick={() => setDlg(pre)}>{label}</button>;
    if (mine) return [b('Trade', { type: 'TRADE', shiftId: mine.id }), b('Time off', { type: 'TIME_OFF', startDate: g.date })];
    if (g.needs > 0) return [b('Pick up', { type: 'PICKUP', shiftId: g.ids.find((id) => !g.members.some((m) => m.id === id)) || g.ids[0] })];
    return [];
  }
  const chip = (k, l) => <button key={k} className={'chip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{l}</button>;

  return (
    <>
      <div className="page-head">
        <h1 className="page-title" style={{ margin: 0 }}>Shifts &amp; Crew</h1>
        <div className="grow" />
        {manage && <button className="ghost" onClick={() => setCopying(true)}>Copy day</button>}
        {manage && <button className="btn sm" onClick={() => setModal({ group: null })}>+ Add shift</button>}
      </div>

      {note && <div className="note">{note}</div>}

      <div className="filters">
        {chip('today', 'Today')}{chip('tomorrow', 'Tomorrow')}{chip('all', 'All dates')}
        <DateInput className="f sm" value={pickDate} onChange={(e) => { setPickDate(e.target.value); setFilter(e.target.value ? 'date' : 'today'); }} />
        <span className="grow" /><span className="muted">{groups.length} shift{groups.length === 1 ? '' : 's'}</span>
      </div>

      {shifts === null ? <div className="muted">Loading…</div> : !byDate.length ? <div className="card empty">No shifts for this view{manage ? '. Use “Add shift” to create one.' : '.'}</div> :
        byDate.map(([date, list]) => (
          <section className="card day" key={date}>
            <h2>{date === today ? 'Today' : prettyDate(date)} <span className="n">{date}</span></h2>
            {manage && list.some((g) => g.draft) && (() => { const n = list.filter((g) => g.draft).length; return (
              <div className="draft-bar"><span><b>{n} draft shift{n === 1 ? '' : 's'}</b> · only supervisors can see {n === 1 ? 'it' : 'them'} until published</span>
                <span className="grow" /><button className="ghost danger" onClick={() => discard(date, n)}>Discard</button><button className="btn sm" onClick={() => publish(date, n)}>Publish</button></div>); })()}
            <div className="crew-grid">
              {list.map((g) => {
                const phase = g.draft ? null : shiftPhase(g, tz);
                return (
                  <div key={g.key} className={'unit' + (isWC(g) ? ' wc' : '') + (g.draft ? ' draft' : '')}>
                    <span className="u">{g.unit}</span>
                    <div className="c">
                      {g.members.map((m) => <div key={m.id}>{m.crew}{m.crewRole ? <span className="muted"> ({m.crewRole})</span> : null}</div>)}
                      {g.needs > 0 && <div className="open">{needsText(g)}</div>}
                      <div className="t">{g.time} · {isNight(g.time) ? '🌙' : '☀️'} · {isWC(g) ? 'Wheelchair' : 'Ambulance'}</div>
                    </div>
                    <div className="unit-side">
                      {g.draft && <span className="pill draft">DRAFT</span>}
                      {phase && <span className={'pill ' + phase}>{phase === 'on' ? 'ON NOW' : 'INCOMING'}</span>}
                      {!g.draft && g.date >= today && reqButtons(g).length > 0 && <div className="acts">{reqButtons(g)}</div>}
                      {manage && <div className="acts"><button className="ghost" onClick={() => setModal({ group: g })}>Edit</button><button className="ghost danger" onClick={() => remove(g)}>Delete</button></div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      {!manage && <p className="muted">You can see shifts, but only supervisors and dispatchers can add, edit or delete them.</p>}

      {copying && <CopyDayDialog shifts={all} defaultTo={filter === 'today' || !wanted ? addDays(today, 1) : wanted} onClose={() => setCopying(false)} onDone={(m, to) => { setCopying(false); setNote(m || ''); setFilter('date'); setPickDate(to); load(); }} />}
      {dlg && <RequestDialog pre={dlg} onClose={() => setDlg(null)} onDone={(m) => { setNote(m || ''); load(); window.dispatchEvent(new Event('requests-changed')); }} />}
      {modal && <ShiftModal group={modal.group} defaultDate={wanted || today} people={people} fleet={fleet} crewMin={crewMin} onClose={() => setModal(null)} onSaved={(m) => { setModal(null); if (m) setNote(m); load(); window.dispatchEvent(new Event('requests-changed')); }} />}
    </>
  );
}
