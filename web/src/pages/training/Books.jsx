import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api.js';
import Avatar from '../../components/Avatar.jsx';
import { BOOKS } from '../../lib/ftoSkills.js';
import Files from './Files.jsx';
import { PROGRAMS, STATUS, bookStats, fmtDate, fmtStamp, ikey, localDate, phaseState, phaseStats, stClass } from '../../lib/training.js';
import DateInput from '../../components/DateInput.jsx';

const stamp = () => new Date().toLocaleDateString('en-US') + ' ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const nameOf = (u) => ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.username || '';

/* Printable copy: hidden on screen, shown when printing or saving as PDF. */
function PrintBook({ book, traineeName, ftoName, data, notes, phaseRows, agency }) {
  const B = BOOKS[book];
  return (
    <div className="tb-print">
      <h1>{agency?.fullName || agency?.name || 'EMSBoard'}: {PROGRAMS[book]} task book</h1>
      <div className="tp-meta"><span><b>Trainee:</b> {traineeName}</span><span><b>FTO:</b> {ftoName || '—'}</span><span><b>Printed:</b> {fmtStamp(new Date().toISOString())}</span></div>
      {B.PHASES.map((p, pi) => {
        const row = phaseRows[pi] || {}; const s = phaseStats(book, data, pi);
        return (
          <section key={p.id} className="tp-phase">
            <h2>{p.name} <small>{s.pct}% competent ({s.done}/{s.total}){row.dueDate ? ' · due ' + fmtDate(row.dueDate) : ''}</small></h2>
            <table>
              <thead><tr><th>Skill</th><th>Status</th><th>Date</th><th>Notes</th></tr></thead>
              <tbody>{B.SKILLS.map((g, gi) => [<tr key={'g' + gi} className="tp-cat"><td colSpan={4}>{g.cat}</td></tr>, ...g.items.map((it, si) => { const v = data[ikey(pi, gi, si)] || {}; return <tr key={gi + '-' + si}><td>{it[0]}</td><td>{v.status || 'Not Started'}</td><td>{v.date || ''}</td><td>{v.note || ''}</td></tr>; })])}</tbody>
            </table>
            <div className="tp-sign">
              <div><span>FTO</span><b>{row.ftoSignedBy ? row.ftoSignedBy + ', ' + fmtStamp(row.ftoSignedAt) : '______________________'}</b></div>
              <div><span>Supervisor</span><b>{row.supSignedBy ? row.supSignedBy + ', ' + fmtStamp(row.supSignedAt) : '______________________'}</b></div>
            </div>
          </section>
        );
      })}
      {notes ? <section className="tp-phase"><h2>Supervisor notes</h2><p style={{ whiteSpace: 'pre-wrap' }}>{notes}</p></section> : null}
    </div>
  );
}

function SignOff({ row, phase, user, edit, sup, traineeId, book, stats, onChange }) {
  const [msg, setMsg] = useState('');
  async function act(action) {
    if (action === 'fto-sign' && stats.done < stats.total && !window.confirm((stats.total - stats.done) + ' skills are not Competent yet. Sign off this phase anyway?')) return;
    setMsg(''); const r = await api('/api/training/phases', { method: 'PUT', body: { traineeId, book, phase, action } });
    if (r.ok) onChange(r.phase); else setMsg(r.msg || 'Could not save');
  }
  const line = (who, by, at, signAct, unsignAct, can, why) => (
    <div className={'so' + (by ? ' done' : '')}>
      <div><div className="so-l">{who}</div>{by ? <div><b>{by}</b> <span className="muted small">{fmtStamp(at)}</span></div> : <div className="muted small">{why || 'Not signed yet'}</div>}</div>
      {by ? (can && <button className="ghost sm" onClick={() => act(unsignAct)}>Remove</button>) : (can && <button className="btn sm" onClick={() => act(signAct)}>Sign as {nameOf(user)}</button>)}
    </div>
  );
  return (
    <div className="signoffs">
      {line('FTO sign-off', row.ftoSignedBy, row.ftoSignedAt, 'fto-sign', 'fto-unsign', edit && !row.supSignedAt)}
      {line('Supervisor sign-off', row.supSignedBy, row.supSignedAt, 'sup-sign', 'sup-unsign', sup && (row.ftoSignedAt || row.supSignedAt), row.ftoSignedAt ? 'Ready for your sign-off' : 'Waits for the FTO')}
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}

export default function Books({ user, edit, sup, trainees, records, phases, reload, reloadPhases, initial, agency }) {
  const own = !edit;
  const [book, setBook] = useState(initial?.book || 'emt');
  const [traineeId, setTraineeId] = useState(initial?.traineeId || (own ? String(user.id) : ''));
  const [ftoName, setFto] = useState(''); const [date, setDate] = useState(localDate());
  const [data, setData] = useState({}); const [notes, setNotes] = useState(''); const [phase, setPhase] = useState(0);
  const [filter, setFilter] = useState('all'); const [open, setOpen] = useState({}); const [status, setStatus] = useState('');
  const timer = useRef(null); const B = BOOKS[book];

  // Trainees see the program they actually have records in.
  useEffect(() => {
    if (!own || initial?.book) return;
    const mine = records.filter((r) => String(r.traineeId || '') === String(user.id)).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
    if (mine) setBook(mine.type);
  }, [own, records, user.id, initial]);

  useEffect(() => {
    if (!traineeId) { setData({}); setNotes(''); setFto(''); return; }
    const rec = records.filter((r) => r.type === book && String(r.traineeId || '') === String(traineeId)).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
    setData(rec?.data || {}); setNotes(rec?.notes || ''); setFto(rec?.fto || ''); setDate(rec?.date || localDate());
  }, [book, traineeId, records]);

  const person = useMemo(() => trainees.find((t) => String(t.id) === String(traineeId)) || (own ? { id: user.id, name: nameOf(user), avatar_url: user.avatar_url, avatar_color: user.avatar_color } : null), [trainees, traineeId, own, user]);
  const traineeName = person?.name || '';
  const phaseRows = [0, 1, 2].map((p) => phases.find((x) => String(x.traineeId) === String(traineeId) && x.book === book && x.phase === p) || {});
  const patchPhaseRow = () => reloadPhases();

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
  async function setDue(v) { await api('/api/training/phases', { method: 'PUT', body: { traineeId, book, phase, dueDate: v } }); reloadPhases(); }

  const stats = phaseStats(book, data, phase); const all = bookStats(book, data); const ph = B.PHASES[phase]; const row = phaseRows[phase];

  const picker = (
    <section className="card tb-pick no-print">
      <div className="form-grid">
        {!own && <label>Trainee<select className="f" value={traineeId} onChange={(e) => setTraineeId(e.target.value)}><option value="">Select trainee…</option>{trainees.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
        <label>Program<select className="f" value={book} onChange={(e) => setBook(e.target.value)} disabled={own}>{Object.entries(PROGRAMS).map(([k, v]) => <option key={k} value={k}>{v} task book</option>)}</select></label>
      </div>
    </section>
  );
  if (!traineeId) return <>{picker}<div className="card empty">{trainees.length ? 'Choose a trainee to open their task book.' : 'Nobody is marked as a trainee yet. Tick "Trainee" on a person in Settings → People.'}</div></>;
  if (own && !records.some((r) => String(r.traineeId || '') === String(user.id))) return <div className="card empty">You do not have a task book yet. Your FTO starts it with your first rated skill.</div>;

  return (
    <div className="tb">
      <div className="tb-screen">
        {picker}
        <section className="card tb-head">
          <Avatar user={person} size={56} />
          <div className="tb-who"><h2>{traineeName}</h2><div className="muted">{PROGRAMS[book]} task book</div></div>
          <div className="tb-fto">
            <label>FTO<input className="f" value={ftoName} disabled={!edit} placeholder="Assigned FTO" onChange={(e) => { setFto(e.target.value); later(data, notes, e.target.value, date); }} /></label>
            <label>Started<DateInput className="f" value={date} disabled={!edit} onChange={(e) => { setDate(e.target.value); later(data, notes, ftoName, e.target.value); }} /></label>
          </div>
          <div className="tb-all"><div className="tb-pct">{all.pct}%</div><div className="muted small">Competent overall</div><div className="progress"><div style={{ width: all.pct + '%' }} /></div></div>
        </section>

        <div className="phases">
          {B.PHASES.map((p, i) => {
            const s = phaseStats(book, data, i); const r = phaseRows[i]; const ps = phaseState(r, s);
            return (
              <button key={p.id} className={'phase' + (i === phase ? ' on' : '')} onClick={() => setPhase(i)}>
                <div className="phase-n">{p.name.split(' - ')[0]}</div>
                <div className="phase-t">{p.name.split(' - ')[1]}</div>
                <div className="progress"><div style={{ width: s.pct + '%' }} /></div>
                <div className="phase-f"><span>{s.pct}% · {s.done}/{s.total}</span><span className={'tv-badge ' + (ps.tone === 'warn' ? 'warnb' : ps.tone)}>{ps.label}</span></div>
                {r.dueDate ? <div className={'phase-d' + (ps.key === 'late' ? ' late' : '')}>Due {fmtDate(r.dueDate)}</div> : null}
              </button>
            );
          })}
        </div>

        <section className="card">
          <div className="tb-ph-h"><div><h2 style={{ margin: 0 }}>{ph.name}</h2><p className="muted" style={{ margin: '4px 0 0' }}>{ph.desc}</p></div>
            <label className="tb-due">Due date<DateInput className="f" value={row.dueDate || ''} disabled={!edit} onChange={(e) => setDue(e.target.value)} /></label></div>
          <div className="tb-filters">{[['all', 'All skills'], ['open', 'Not Competent yet'], ['rem', 'Remediation']].map(([k, l]) => <button key={k} className={'chip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{l}</button>)}
            <span className="grow" /><span className="muted small">{edit ? status || 'Changes save automatically' : 'View only'}</span></div>
        </section>

        {B.SKILLS.map((g, gi) => {
          const items = g.items.map((it, si) => ({ it, si, v: data[ikey(phase, gi, si)] || { status: 'Not Started' } })).filter(({ v }) => filter === 'all' || (filter === 'rem' ? v.status === 'Remediation' : v.status !== 'Competent' && v.status !== 'N/A'));
          if (!items.length) return null;
          const done = g.items.filter((_, si) => (data[ikey(phase, gi, si)] || {}).status === 'Competent').length; const na = g.items.filter((_, si) => (data[ikey(phase, gi, si)] || {}).status === 'N/A').length; const shut = open[gi] === false;
          return (
            <section className="card skillgrp" key={g.cat}>
              <button className="grp-h" onClick={() => setOpen({ ...open, [gi]: shut })}><b>{g.cat}</b><span className={'grp-c' + (done + na === g.items.length ? ' ok' : '')}>{done}/{g.items.length - na} competent</span><span className="chev">{shut ? '▸' : '▾'}</span></button>
              {!shut && items.map(({ it, si, v }) => { const k = ikey(phase, gi, si); return (
                <div className="skill2" key={k}>
                  <div className="sk-main"><b>{it[0]}</b><div className="muted small">{it[1]}</div>{v.date ? <div className="muted small">Rated {v.date}</div> : null}</div>
                  <select className={'f st ' + stClass(v.status)} value={v.status || 'Not Started'} disabled={!edit} onChange={(e) => rate(k, { status: e.target.value })} aria-label={'Status of ' + it[0]}>{STATUS.map((x) => <option key={x}>{x}</option>)}</select>
                  <input className="f sk-note" placeholder={edit ? 'Run number, what went well, what to work on' : ''} disabled={!edit} value={v.note || ''} onChange={(e) => rate(k, { note: e.target.value })} aria-label={'Note for ' + it[0]} />
                </div>
              ); })}
            </section>
          );
        })}

        <section className="card">
          <h2>Sign-off for {ph.name.split(' - ')[0]}</h2>
          <SignOff row={row} phase={phase} user={user} edit={edit} sup={sup} traineeId={traineeId} book={book} stats={stats} onChange={patchPhaseRow} />
        </section>

        <section className="card">
          <b>Supervisor notes{book === 'paramedic' ? ' and medical director review' : ''}</b>
          <textarea className="f" rows={3} style={{ width: '100%', height: 'auto', padding: 10, marginTop: 6 }} disabled={!edit} value={notes} placeholder="Comments, remediation plan, clearance…" onChange={(e) => { setNotes(e.target.value); later(data, e.target.value, ftoName, date); }} />
        </section>
        <section className="card"><Files ownerType="book" ownerId={traineeId + ':' + book} canWrite={edit} label="Attachments (evaluations, run reports, certificates)" /></section>
        <div className="acts-row no-print"><button className="ghost" onClick={() => window.print()}>Print / save as PDF</button></div>
      </div>
      <PrintBook book={book} traineeName={traineeName} ftoName={ftoName} data={data} notes={notes} phaseRows={phaseRows} agency={agency} />
    </div>
  );
}
