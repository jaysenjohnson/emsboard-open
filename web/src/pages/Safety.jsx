import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { can } from '../lib/perm.js';
import IncidentModal from '../components/IncidentModal.jsx';

const LEVELS = ['INFO', 'WARNING', 'ALERT'];
const fmt = (s) => { try { return new Date(s).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
const sevTone = { Critical: 'bad', High: 'bad', Medium: 'warn', Low: '' };
const stTone = { New: 'info', 'In Review': 'warn', Resolved: 'ok' };

function SafetyMessage({ user }) {
  const manage = can(user, 'dispatch.manage');
  const [cur, setCur] = useState(null);
  const [text, setText] = useState(''); const [level, setLevel] = useState('INFO'); const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const a = await api('/api/safety-message'); if (a.ok) setCur(a.safetyMessage);
  }, []);
  useEffect(() => { load(); }, [load]);
  async function post() { if (!text.trim()) return; const r = await api('/api/safety-message', { method: 'PUT', body: { text, level } }); setMsg(r.ok ? 'Posted' : r.msg || 'Failed'); setText(''); load(); }
  async function clear() { const r = await api('/api/safety-message', { method: 'DELETE' }); setMsg(r.msg || ''); load(); }
  return (
    <section className="card" style={{ marginBottom: 'var(--gap)' }}>
      <h2>Safety message</h2>
      {cur?.text ? <div className={'safety-now ' + cur.level}><b>{cur.level}</b> {cur.text}<div className="muted" style={{ fontSize: 12 }}>{cur.updatedBy} · {fmt(cur.updatedAt)}</div></div> : <div className="empty">No safety message is posted.</div>}
      {manage && (
        <div className="safety-form">
          <input className="f" placeholder="New message for the whole agency (replaces the current one)" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
          <select className="f" value={level} onChange={(e) => setLevel(e.target.value)}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
          <button className="btn sm" onClick={post} disabled={!text.trim()}>Post</button>
          {cur?.text && <button className="ghost" onClick={clear}>Clear</button>}
        </div>
      )}
      {msg && <div className="muted">{msg}</div>}
    </section>
  );
}

function IncidentRow({ x, open, onToggle, manage, people, onSaved }) {
  const [st, setSt] = useState(x.status); const [as, setAs] = useState(x.assignedTo || ''); const [nt, setNt] = useState(x.adminNotes || ''); const [msg, setMsg] = useState('');
  async function save() {
    setMsg('Saving…');
    const p = people.find((q) => q.u === as);
    const r = await api('/api/incidents/' + x.id, { method: 'PUT', body: { status: st, notes: nt, assignedTo: as, assignedName: as ? (p?.n || as) : '' } });
    if (r.ok) onSaved(); else setMsg('Error: ' + (r.msg || 'failed'));
  }
  return (
    <div className="inc">
      <div className="inc-main" onClick={onToggle}>
        <div style={{ minWidth: 0 }}><b>{x.title}</b><div className="muted" style={{ fontSize: 12 }}>{x.type} · {x.date}{x.time ? ' ' + x.time : ''}{x.location ? ' · ' + x.location : ''}</div></div>
        <span className={'sbadge ' + (sevTone[x.severity] || '')}>{x.severity}</span>
        <span className={'sbadge ' + (stTone[x.status] || '')}>{x.status}</span>
        <span className="muted hide-s">{x.assignedName || 'Unassigned'}</span>
      </div>
      {open && (
        <div className="inc-det">
          <label>What happened</label><div className="pre">{x.description}</div>
          {x.actionsTaken && <><label>Actions taken</label><div className="pre">{x.actionsTaken}</div></>}
          {x.peopleInvolved && <><label>People involved</label><div>{x.peopleInvolved}</div></>}
          <label>Reported by</label><div>{x.reporterName} on {fmt(x.createdAt)}</div>
          {x.resolvedAt && <><label>Resolved</label><div>{fmt(x.resolvedAt)}</div></>}
          {manage ? (
            <>
              <div className="form-grid">
                <label>Status<select className="f" value={st} onChange={(e) => setSt(e.target.value)}>{['New', 'In Review', 'Resolved'].map((s) => <option key={s}>{s}</option>)}</select></label>
                <label>Assigned to<select className="f" value={as} onChange={(e) => setAs(e.target.value)}><option value="">Unassigned</option>{people.map((p) => <option key={p.u} value={p.u}>{p.n}</option>)}</select></label>
              </div>
              <label>Supervisor notes<textarea className="f area" rows={3} value={nt} onChange={(e) => setNt(e.target.value)} /></label>
              <div><button className="btn sm" onClick={save}>Save</button> <span className="muted">{msg}</span></div>
            </>
          ) : x.adminNotes ? <><label>Supervisor notes</label><div className="pre">{x.adminNotes}</div></> : null}
        </div>
      )}
    </div>
  );
}

export default function Safety({ user }) {
  const manage = can(user, 'users.manage');
  const [all, setAll] = useState(null); const [people, setPeople] = useState([]); const [f, setF] = useState('all'); const [open, setOpen] = useState(null); const [modal, setModal] = useState(false);
  const load = useCallback(async () => { const r = await api('/api/incidents'); if (r.ok) setAll(r.incidents || []); }, []);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden && open === null) load(); }, 30000); return () => clearInterval(t); }, [load, open]);
  useEffect(() => { window.addEventListener('emsboard:incident', load); return () => window.removeEventListener('emsboard:incident', load); }, [load]);
  useEffect(() => { if (manage) api('/api/people').then((d) => d.ok && setPeople((d.users || []).map((p) => ({ u: p.username, n: ((p.firstName || '') + ' ' + (p.lastName || '')).trim() || p.username })))).catch(() => {}); }, [manage]);
  const mine = (x) => String(x.reporter) === String(user.username) || String(x.reporterId) === String(user.id);
  const list = (all || []).filter((x) => f === 'all' || (f === 'mine' ? mine(x) : x.status === f));
  const n = (k) => (all || []).filter((x) => k === 'all' || (k === 'mine' ? mine(x) : x.status === k)).length;
  return (
    <>
      <div className="page-head"><h1 className="page-title" style={{ margin: 0 }}>Safety</h1></div>
      <SafetyMessage user={user} />
      <section className="card">
        <div className="page-head" style={{ marginBottom: 6 }}>
          <div><h2 style={{ margin: 0 }}>Incident log</h2><div className="muted">Supervisors assign and close. Crew members see only their own reports.</div></div>
          <div className="grow" /><button className="btn sm" onClick={() => setModal(true)}>Report incident</button>
        </div>
        <div className="filters">{[['all', 'All'], ['New', 'New'], ['In Review', 'In review'], ['Resolved', 'Resolved'], ['mine', 'My reports']].map(([k, l]) => <button key={k} className={'chip' + (f === k ? ' on' : '')} onClick={() => { setF(k); setOpen(null); }}>{l} {n(k)}</button>)}</div>
        {all === null ? <div className="muted">Loading…</div> : list.length ? list.map((x) => <IncidentRow key={x.id} x={x} open={open === x.id} onToggle={() => setOpen(open === x.id ? null : x.id)} manage={manage} people={people} onSaved={() => { setOpen(null); load(); }} />) : <div className="empty">{all.length ? 'No incidents for this filter.' : 'No incidents reported yet.'}</div>}
      </section>
      {modal && <IncidentModal onClose={() => setModal(false)} onDone={load} />}
    </>
  );
}
