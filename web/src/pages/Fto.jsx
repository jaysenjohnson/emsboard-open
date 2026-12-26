import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { BOOKS } from '../lib/ftoSkills.js';

const STATUS = ['Not Started', 'Observed', 'Assist', 'Independent', 'Competent', 'Remediation'];
const role = (u) => String(u.role || '').toLowerCase();
const canEditBook = (u) => ['admin', 'agency_admin', 'supervisor', 'fto'].includes(role(u));
const isSup = (u) => ['admin', 'agency_admin', 'supervisor'].includes(role(u));
const key = (p, g, i) => p + '-' + g + '-' + i;
const stamp = () => new Date().toLocaleDateString('en-US') + ' ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const today = () => new Date().toISOString().slice(0, 10);

function competentCount(book, data) {
  let comp = 0, total = 0;
  BOOKS[book].SKILLS.forEach((g, gi) => g.items.forEach((_, si) => BOOKS[book].PHASES.forEach((__, pi) => { total++; if ((data[key(pi, gi, si)] || {}).status === 'Competent') comp++; })));
  return total ? Math.round((comp / total) * 100) : 0;
}

/* ---------- Task book ---------- */
function TaskBook({ user, trainees, records, reload, initial }) {
  const edit = canEditBook(user);
  const [book, setBook] = useState(initial?.book || 'emt');
  const own = !edit; // a trainee only sees their own record
  const [traineeId, setTraineeId] = useState(initial?.traineeId || (own ? String(user.id) : ''));
  const [ftoName, setFto] = useState(''); const [date, setDate] = useState(today());
  const [data, setData] = useState({}); const [notes, setNotes] = useState(''); const [phase, setPhase] = useState(0);
  const [status, setStatus] = useState(''); const timer = useRef(null); const loaded = useRef('');
  const B = BOOKS[book];

  useEffect(() => {
    if (!traineeId) { setData({}); setNotes(''); setFto(''); loaded.current = ''; return; }
    const rec = records.filter((r) => r.type === book && String(r.traineeId || '') === String(traineeId)).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
    setData(rec?.data || {}); setNotes(rec?.notes || ''); setFto(rec?.fto || ''); setDate(rec?.date || today());
    loaded.current = book + ':' + traineeId;
  }, [book, traineeId, records]);

  const traineeName = useMemo(() => (trainees.find((t) => String(t.id) === String(traineeId)) || {}).name || '', [trainees, traineeId]);
  const save = useCallback(async (d, n, f, dt) => {
    if (!traineeId) return;
    setStatus('Saving…');
    const r = await api('/api/fto', { method: 'POST', body: { type: book, traineeId, trainee: traineeName, fto: f, date: dt, data: d, notes: n } });
    setStatus(r.ok ? 'Saved ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : r.msg || 'Save failed');
    if (r.ok) reload();
  }, [book, traineeId, traineeName, reload]);
  const later = (d, n, f, dt) => { clearTimeout(timer.current); timer.current = setTimeout(() => save(d, n, f, dt), 700); };
  useEffect(() => () => clearTimeout(timer.current), []);

  const rate = (k, patch) => { const nd = { ...data, [k]: { ...(data[k] || {}), ...patch } }; if (patch.status) nd[k].date = stamp(); setData(nd); later(nd, notes, ftoName, date); };
  let total = 0, comp = 0;
  B.SKILLS.forEach((g, gi) => g.items.forEach((_, si) => { total++; if ((data[key(phase, gi, si)] || {}).status === 'Competent') comp++; }));
  const pct = total ? Math.round((comp / total) * 100) : 0; const ph = B.PHASES[phase];

  return (
    <div className="fto">
      <section className="card">
        <div className="form-grid">
          <label>Program<select className="f" value={book} onChange={(e) => setBook(e.target.value)}><option value="emt">EMT task book</option><option value="paramedic">Paramedic task book</option></select></label>
          <label>Trainee<select className="f" value={traineeId} onChange={(e) => setTraineeId(e.target.value)} disabled={own}><option value="">Select trainee…</option>{trainees.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}{own && <option value={user.id}>{user.firstName} {user.lastName}</option>}</select></label>
          <label>FTO name<input className="f" value={ftoName} disabled={!edit} onChange={(e) => { setFto(e.target.value); later(data, notes, e.target.value, date); }} /></label>
        </div>
      </section>
      {!traineeId ? <div className="card empty">Choose a trainee to open their task book.</div> : (
        <>
          <div className="tabs">{B.PHASES.map((p, i) => <button key={p.id} className={'tab' + (i === phase ? ' on' : '')} onClick={() => setPhase(i)}>{p.name}</button>)}</div>
          <section className="card">
            <div className="nt" style={{ display: 'flex', justifyContent: 'space-between' }}><b>{ph.name}</b><b>{pct}% Competent ({comp}/{total})</b></div>
            <div className="progress"><div style={{ width: pct + '%' }} /></div>
            <p className="muted" style={{ marginBottom: 0 }}>{ph.desc}</p>
          </section>
          {B.SKILLS.map((g, gi) => (
            <section className="card" key={g.cat}>
              <h2>{g.cat}</h2>
              {g.items.map((s, si) => {
                const k = key(phase, gi, si); const v = data[k] || { status: 'Not Started' };
                return (
                  <div className="skill" key={k}>
                    <div><b>{s[0]}</b> {v.status !== 'Not Started' && <span className={'spill ' + v.status}>{v.status}</span>}<div className="muted small">{s[1]}</div>{v.date ? <div className="muted small">{v.date}</div> : null}</div>
                    <div className="skill-in">
                      <select className="f" value={v.status || 'Not Started'} disabled={!edit} onChange={(e) => rate(k, { status: e.target.value })}>{STATUS.map((x) => <option key={x}>{x}</option>)}</select>
                      <input className="f" placeholder="Run #, what went well, FTO initials" disabled={!edit} value={v.note || ''} onChange={(e) => rate(k, { note: e.target.value })} />
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
          <section className="card">
            <b>Supervisor notes{book === 'paramedic' ? ' / medical director review' : ''}</b>
            <textarea className="f" rows={3} style={{ width: '100%', height: 'auto', padding: 10, marginTop: 6 }} disabled={!edit} value={notes} placeholder="Comments, remediation plan…" onChange={(e) => { setNotes(e.target.value); later(data, e.target.value, ftoName, date); }} />
            <div className="acts-row no-print"><button className="ghost" onClick={() => window.print()}>Print / PDF</button><span className="muted" style={{ alignSelf: 'center' }}>{edit ? status || 'Changes save automatically' : 'View only'}</span></div>
          </section>
        </>
      )}
    </div>
  );
}

/* ---------- Supervisor roster ---------- */
function Roster({ user, trainees, records, openBook }) {
  const [sup, setSup] = useState(null); const [pick, setPick] = useState(''); const [fto, setFto] = useState(''); const [start, setStart] = useState(today()); const [msg, setMsg] = useState(''); const [notes, setNotes] = useState('');
  const load = useCallback(async () => { const r = await api('/api/fto-supervisor'); if (r.ok) { setSup({ trainees: r.trainees || [], deleted: r.deleted || [] }); setNotes(r.notes || ''); } }, []);
  useEffect(() => { load(); }, [load]);
  if (!sup) return <div className="muted">Loading…</div>;
  const norm = (s) => String(s || '').trim().toLowerCase();
  const tracked = new Set(sup.trainees.map((t) => norm(t.name)));
  const avail = trainees.filter((t) => !tracked.has(norm(t.name)));
  const persist = async (list, deleted, okMsg) => { const r = await api('/api/fto-supervisor', { method: 'POST', body: { trainees: list, deleted } }); setMsg(r.ok ? okMsg : r.msg || 'Failed'); load(); };
  const withProg = (t) => { const tu = trainees.find((x) => norm(x.name) === norm(t.name)); const rec = tu && records.filter((r) => String(r.traineeId) === String(tu.id)).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0]; return { ...t, progress: rec ? competentCount(rec.type === 'paramedic' ? 'paramedic' : 'emt', rec.data || {}) : t.progress || 0, userId: tu?.id, book: rec?.type || 'emt' }; };
  const add = () => { const t = trainees.find((x) => String(x.id) === String(pick)); if (!t) return setMsg('Choose a trainee first'); persist([...sup.trainees, { name: t.name, date: start, fto, phase: 1, progress: 0, notes: '' }], sup.deleted.filter((d) => d !== norm(t.name)), 'Added ' + t.name); setPick(''); setFto(''); };
  const upd = (i, patch) => persist(sup.trainees.map((t, j) => (j === i ? { ...t, ...patch } : t)), sup.deleted, 'Saved');
  const remove = (i) => { const t = sup.trainees[i]; if (!window.confirm('Remove ' + t.name + ' from the list?')) return; persist(sup.trainees.filter((_, j) => j !== i), [...new Set([...sup.deleted, norm(t.name)])], 'Removed ' + t.name); };
  const saveNotes = async () => { const r = await api('/api/fto-supervisor', { method: 'POST', body: { notes } }); setMsg(r.ok ? 'Notes saved' : r.msg || 'Failed'); };
  const count = (p) => sup.trainees.filter((t) => t.phase === p).length;
  return (
    <>
      <section className="card">
        <h2>Add a trainee</h2>
        {trainees.length === 0 ? <div className="muted">Nobody is marked as a trainee yet. Tick "Trainee" on a person in Settings → People.</div> : (
          <div className="form-grid">
            <label>Trainee<select className="f" value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Select…</option>{avail.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
            <label>Start date<input className="f" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label>Assigned FTO<input className="f" value={fto} onChange={(e) => setFto(e.target.value)} /></label>
            <div style={{ alignSelf: 'end' }}><button className="btn sm" onClick={add}>+ Add trainee</button></div>
          </div>
        )}
        {msg && <div className="muted">{msg}</div>}
      </section>
      <section className="card">
        <h2>All trainees</h2>
        {!sup.trainees.length ? <div className="empty">No trainees yet.</div> : sup.trainees.map(withProg).map((t, i) => (
          <div className="trainee" key={t.name}>
            <div className="nt" style={{ display: 'flex', justifyContent: 'space-between' }}><b>{t.name}</b><span className={'spill ' + (t.phase === 4 ? 'Competent' : 'Independent')}>{t.phase === 4 ? 'Cleared' : 'Phase ' + t.phase}</span></div>
            <div className="muted small">FTO: {t.fto || '—'} · Start: {t.date}</div>
            <div className="progress"><div style={{ width: t.progress + '%' }} /></div>
            <div className="muted small">{t.progress}% competent overall</div>
            <div className="acts-row">
              <select className="f" value={t.phase} onChange={(e) => upd(i, { phase: +e.target.value })}><option value="1">Phase 1 - Orientation</option><option value="2">Phase 2 - Supervised Practice</option><option value="3">Phase 3 - Evaluation</option><option value="4">Cleared</option></select>
              {t.phase < 4 && <button className="btn sm" onClick={() => upd(i, { phase: t.phase + 1 })}>Advance phase →</button>}
              {t.userId && <button className="ghost" onClick={() => openBook(t.book, t.userId)}>Open task book</button>}
              {isSup(user) && <button className="ghost danger" onClick={() => remove(i)}>Remove</button>}
            </div>
          </div>
        ))}
      </section>
      <section className="card">
        <b>Supervisor sign-off / notes</b>
        <textarea className="f" rows={3} style={{ width: '100%', height: 'auto', padding: 10, marginTop: 6 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Phase advancement, remediation plan, clearance…" />
        <div className="acts-row"><button className="btn sm" onClick={saveNotes}>Save notes</button></div>
      </section>
      <section className="card"><h2>Phase summary</h2><table className="tbl"><tbody><tr><td>Phase 1 · Orientation</td><td>{count(1)}</td></tr><tr><td>Phase 2 · Supervised practice</td><td>{count(2)}</td></tr><tr><td>Phase 3 · Evaluation</td><td>{count(3)}</td></tr><tr><td>Cleared</td><td>{count(4)}</td></tr></tbody></table></section>
    </>
  );
}

export default function Fto({ user }) {
  const edit = canEditBook(user);
  const [tab, setTab] = useState(isSup(user) ? 'roster' : 'book'); const [trainees, setTrainees] = useState([]); const [records, setRecords] = useState([]); const [initial, setInitial] = useState(null);
  const reload = useCallback(async () => { const r = await api('/api/fto'); if (r.ok) setRecords(r.fto || []); }, []);
  useEffect(() => { reload(); if (edit) api('/api/fto/trainees').then((r) => r.ok && setTrainees(r.trainees || [])); }, [reload, edit]);
  const openBook = (book, traineeId) => { setInitial({ book, traineeId: String(traineeId) }); setTab('book'); };
  return (
    <>
      <div className="page-head no-print"><h1 className="page-title" style={{ margin: 0 }}>FTO training</h1><span className="muted">Field training task books</span></div>
      {isSup(user) && <div className="tabs no-print"><button className={'tab' + (tab === 'roster' ? ' on' : '')} onClick={() => setTab('roster')}>Trainees</button><button className={'tab' + (tab === 'book' ? ' on' : '')} onClick={() => setTab('book')}>Task book</button></div>}
      {tab === 'roster' && isSup(user) ? <Roster user={user} trainees={trainees} records={records} openBook={openBook} /> : <TaskBook key={initial ? initial.book + initial.traineeId : 'x'} user={user} trainees={trainees} records={records} reload={reload} initial={initial} />}
    </>
  );
}
