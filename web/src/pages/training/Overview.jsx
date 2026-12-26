import { useMemo } from 'react';
import Avatar from '../../components/Avatar.jsx';
import { BOOKS } from '../../lib/ftoSkills.js';
import Links from './Links.jsx';
import { prettyDate } from '../../lib/shifts.js';
import { PROGRAMS, bookStats, certState, fmtDate, latestByType, phaseState, phaseStats } from '../../lib/training.js';

const badge = (t) => (t === 'warn' ? 'warnb' : t);
const defaultBook = (t) => (/paramedic/i.test(t.position || '') ? 'paramedic' : 'emt');

function Stat({ label, value, sub, tone }) { return <div className="stat"><div className="l">{label}</div><div className="v">{value}</div><div className={'s ' + (tone || 'muted')}>{sub}</div></div>; }

function Events({ events }) {
  return (
    <section className="card">
      <h2>Upcoming training events</h2>
      {events.length ? events.slice(0, 8).map((e) => <div className="ev" key={e.id}><b>{e.title}</b><br /><small>{prettyDate(e.date)} · {e.time}</small>{e.notes ? <div className="muted">{e.notes}</div> : null}</div>) : <div className="empty">Nothing scheduled. Add events of type Training on the Calendar.</div>}
    </section>
  );
}

function CertAlerts({ certs, manage, warn, go }) {
  const list = certs.map((c) => ({ ...c, st: certState(c.expires, warn) })).filter((c) => c.st.key === 'expired' || c.st.key === 'soon').sort((a, b) => a.st.days - b.st.days);
  return (
    <section className="card">
      <h2>Certifications needing attention</h2>
      {list.length ? list.slice(0, 8).map((c) => <div className="alrow" key={c.id}><div><b>{manage ? c.userName + ': ' : ''}{c.kind}</b>{c.name ? <span className="muted"> · {c.name}</span> : null}<div className="muted small">Expires {fmtDate(c.expires)}</div></div><span className={'tv-badge ' + badge(c.st.tone)}>{c.st.label}</span></div>) : <div className="empty">Everything is current.</div>}
      <button className="ghost linkbtn" onClick={() => go('certs')}>{manage ? 'All certifications →' : 'My certifications →'}</button>
    </section>
  );
}

// Trainee: their own progress.
function Mine({ user, records, phases, certs, warn, events, manageLinks, go }) {
  const mine = latestByType(records.filter((r) => String(r.traineeId || '') === String(user.id)));
  return (
    <div className="dash">
      <div className="stack">
        {mine.length ? mine.map((r) => {
          const B = BOOKS[r.type]; const all = bookStats(r.type, r.data || {});
          return (
            <section className="card" key={r.id}>
              <div className="tb-ph-h"><h2 style={{ margin: 0 }}>{PROGRAMS[r.type]} task book</h2><b>{all.pct}% competent</b></div>
              <div className="progress"><div style={{ width: all.pct + '%' }} /></div>
              <div className="phases small">{B.PHASES.map((p, i) => { const s = phaseStats(r.type, r.data || {}, i); const row = phases.find((x) => String(x.traineeId) === String(user.id) && x.book === r.type && x.phase === i) || {}; const ps = phaseState(row, s);
                return <div className="phase static" key={p.id}><div className="phase-n">{p.name.split(' - ')[0]}</div><div className="phase-t">{p.name.split(' - ')[1]}</div><div className="progress"><div style={{ width: s.pct + '%' }} /></div><div className="phase-f"><span>{s.pct}%</span><span className={'tv-badge ' + badge(ps.tone)}>{ps.label}</span></div>{row.dueDate ? <div className={'phase-d' + (ps.key === 'late' ? ' late' : '')}>Due {fmtDate(row.dueDate)}</div> : null}</div>; })}</div>
              <button className="ghost linkbtn" onClick={() => go('books')}>Open my task book →</button>
            </section>
          );
        }) : <section className="card"><h2>My task book</h2><div className="empty">You do not have a task book. If you are a new hire, your FTO starts it with your first rated skill.</div></section>}
        <CertAlerts certs={certs} manage={false} warn={warn} go={go} />
      </div>
      <div className="stack"><Events events={events} /><Links manage={manageLinks} /></div>
    </div>
  );
}

export default function Overview({ user, edit, sup, trainees, records, phases, certs, warn, events, manageLinks, openBook, go }) {
  const rows = useMemo(() => {
    const out = [];
    trainees.forEach((t) => {
      const recs = latestByType(records.filter((r) => String(r.traineeId || '') === String(t.id)));
      const list = recs.length ? recs : [{ type: defaultBook(t), data: {}, fto: '', date: '' }];
      list.forEach((r) => {
        const data = r.data || {}; const all = bookStats(r.type, data);
        const prs = [0, 1, 2].map((p) => phases.find((x) => String(x.traineeId) === String(t.id) && x.book === r.type && x.phase === p) || {});
        const cur = prs.findIndex((p) => !p.supSignedAt); const idx = cur === -1 ? 2 : cur;
        const st = cur === -1 ? { key: 'cleared', label: 'Cleared', tone: 'ok' } : phaseState(prs[idx], phaseStats(r.type, data, idx));
        out.push({ t, r, all, idx, cleared: cur === -1, st, due: cur === -1 ? '' : prs[idx].dueDate || '' });
      });
    });
    const rank = { late: 0, await: 1, prog: 2, new: 3, signed: 4, cleared: 5 };
    return out.sort((a, b) => (rank[a.st.key] ?? 9) - (rank[b.st.key] ?? 9) || a.t.name.localeCompare(b.t.name));
  }, [trainees, records, phases]);

  if (!edit) return <Mine user={user} records={records} phases={phases} certs={certs || []} warn={warn} events={events} manageLinks={manageLinks} go={go} />;
  const cs = (certs || []).map((c) => certState(c.expires, warn));
  const late = rows.filter((x) => x.st.key === 'late').length; const wait = rows.filter((x) => x.st.key === 'await').length;
  const active = rows.filter((x) => !x.cleared).length;
  const expired = cs.filter((c) => c.key === 'expired').length; const soon = cs.filter((c) => c.key === 'soon').length;
  return (
    <>
      <div className="stats">
        <Stat label="Trainees in program" value={active} sub={rows.length - active ? (rows.length - active) + ' cleared' : 'none cleared yet'} />
        <Stat label="Overdue phases" value={late} sub={late ? 'Past their due date' : 'On schedule'} tone={late ? 'bad' : 'ok'} />
        <Stat label="Waiting for supervisor" value={wait} sub={wait ? 'FTO has signed' : 'Nothing waiting'} tone={wait ? 'warn' : 'muted'} />
        <Stat label="Certifications" value={expired + soon} sub={expired ? expired + ' expired, ' + soon + ' expiring' : soon ? soon + ' expiring soon' : 'All current'} tone={expired ? 'bad' : soon ? 'warn' : 'ok'} />
      </div>
      <div className="dash">
        <div className="stack">
          <section className="card">
            <h2>Trainees</h2>
            {!rows.length ? <div className="empty">Nobody is marked as a trainee yet. Tick "Trainee" on a person in Settings → People.</div> : (
              <div className="tbl-wrap"><table className="tbl tr-tbl"><thead><tr><th>Trainee</th><th>Program</th><th>Phase</th><th style={{ width: '22%' }}>Progress</th><th>Due</th><th>Status</th><th /></tr></thead><tbody>
                {rows.map((x) => (
                  <tr key={x.t.id + x.r.type}>
                    <td><div className="who"><Avatar user={x.t} size={30} /><div><b>{x.t.name}</b>{x.r.fto ? <div className="muted small">FTO {x.r.fto}</div> : null}</div></div></td>
                    <td>{PROGRAMS[x.r.type]}</td>
                    <td>{x.cleared ? 'Done' : 'Phase ' + (x.idx + 1)}</td>
                    <td><div className="progress" style={{ margin: '0 0 3px' }}><div style={{ width: x.all.pct + '%' }} /></div><span className="muted small">{x.all.pct}% competent</span></td>
                    <td>{x.due ? fmtDate(x.due) : <span className="muted">—</span>}</td>
                    <td><span className={'tv-badge ' + badge(x.st.tone)}>{x.st.label}</span></td>
                    <td className="right"><button className="ghost sm" onClick={() => openBook(x.r.type, x.t.id)}>Open book</button></td>
                  </tr>
                ))}
              </tbody></table></div>
            )}
          </section>
          <CertAlerts certs={certs || []} manage warn={warn} go={go} />
        </div>
        <div className="stack"><Events events={events} /><Links manage={manageLinks} /></div>
      </div>
    </>
  );
}
