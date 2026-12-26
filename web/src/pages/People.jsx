import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import { titleOf } from '../lib/perm.js';

export default function People() {
  const [list, setList] = useState(null); const [q, setQ] = useState('');
  useEffect(() => { api('/api/people').then((r) => setList(r.ok ? r.users.map((u) => ({ ...u, name: ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.username, user: u.username })).sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: 'base' })) : [])); }, []);
  const shown = useMemo(() => (list || []).filter((u) => (u.name + ' ' + u.user + ' ' + u.position + ' ' + u.role).toLowerCase().includes(q.trim().toLowerCase())), [list, q]);
  return (
    <div>
      <h1>People</h1>
      <input className="f" style={{ maxWidth: 360, marginBottom: 12 }} placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
      {!list ? <div className="muted">Loading…</div> : (
        <div className="people-grid">{shown.map((u) => (
          <Link className="card person" key={u.id} to={'/people/' + u.id}><Avatar user={u} size={44} /><div><b>{u.name}</b><div className="muted small">{titleOf(u) || u.role}{u.sharedFrom ? ' · from ' + (u.sharedFromName || u.sharedFrom) : ''}</div></div></Link>
        ))}{shown.length === 0 && <div className="muted">No one matches.</div>}</div>
      )}
    </div>
  );
}
