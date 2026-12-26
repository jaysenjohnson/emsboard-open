import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { can } from '../lib/perm.js';
import { nowParts } from '../lib/shifts.js';
import Books from './training/Books.jsx';
import Certs from './training/Certs.jsx';
import Overview from './training/Overview.jsx';

const nameOf = (u) => ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.username || '';

export default function Training({ user, agency }) {
  const tz = agency?.timezone || 'America/Los_Angeles';
  const sup = can(user, 'training.manage');
  const edit = sup || !!user.isFto;
  const [sp, setSp] = useSearchParams(); const tab = sp.get('tab') || 'overview';
  const [records, setRecords] = useState([]); const [trainees, setTrainees] = useState([]); const [phases, setPhases] = useState([]);
  const [certs, setCerts] = useState(null); const [people, setPeople] = useState([]); const [events, setEvents] = useState([]); const [warn, setWarn] = useState(60);

  const loadRecords = useCallback(async () => { const r = await api('/api/fto'); if (r.ok) setRecords(r.fto || []); }, []);
  const loadPhases = useCallback(async () => { const r = await api('/api/training/phases'); if (r.ok) setPhases(r.phases || []); }, []);
  const loadCerts = useCallback(async () => { const r = await api('/api/training/certs'); setCerts(r.ok ? r.certs : []); }, []);
  useEffect(() => {
    loadRecords(); loadPhases(); loadCerts();
    api('/api/training/settings').then((r) => r.ok && setWarn(r.settings.certWarnDays));
    if (edit) api('/api/fto/trainees').then((r) => r.ok && setTrainees(r.trainees || []));
    if (sup) api('/api/users').then((r) => r.ok && setPeople((r.users || []).map((u) => ({ id: u.id, name: nameOf(u) })).sort((a, b) => a.name.localeCompare(b.name))));
    const today = nowParts(tz).date;
    api('/api/dashboard').then((d) => d.ok && setEvents((d.events || []).filter((e) => e.type === 'TRAINING' && e.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))));
  }, [loadRecords, loadPhases, loadCerts, edit, sup, tz]);

  const hasBook = edit || records.some((r) => String(r.traineeId || '') === String(user.id));
  const tabs = useMemo(() => [['overview', 'Overview'], ...(hasBook ? [['books', 'Task books']] : []), ['certs', 'Certifications']], [hasBook]);
  const go = (t, extra = {}) => setSp({ tab: t, ...extra });
  const openBook = (book, traineeId) => go('books', { b: book, t: String(traineeId) });
  const initial = sp.get('t') ? { book: sp.get('b') || 'emt', traineeId: sp.get('t') } : null;
  const cur = tabs.some(([k]) => k === tab) ? tab : 'overview';

  return (
    <>
      <div className="page-head no-print"><h1 className="page-title" style={{ margin: 0 }}>Training</h1><span className="muted">Task books, certifications and CE</span></div>
      <div className="tabs no-print">{tabs.map(([k, l]) => <button key={k} className={'tab' + (cur === k ? ' on' : '')} onClick={() => go(k)}>{l}</button>)}</div>
      {cur === 'overview' && <Overview user={user} edit={edit} sup={sup} trainees={trainees} records={records} phases={phases} certs={certs || []} warn={warn} events={events} manageLinks={can(user, 'dispatch.manage')} openBook={openBook} go={go} />}
      {cur === 'books' && <Books key={initial ? initial.book + initial.traineeId : 'x'} user={user} edit={edit} sup={sup} trainees={trainees} records={records} phases={phases} reload={loadRecords} reloadPhases={loadPhases} initial={initial} agency={agency} />}
      {cur === 'certs' && <Certs user={user} manage={sup} warn={warn} certs={certs} people={sup ? people : []} reload={loadCerts} />}
    </>
  );
}
