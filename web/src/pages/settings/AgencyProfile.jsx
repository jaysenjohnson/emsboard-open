import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import AgencyForm from '../../components/AgencyForm.jsx';

// An agency admin's own agency: name, logo, colours, weather location.
export function AgencyProfile({ agencyId, onSaved }) {
  const [a, setA] = useState(null);
  useEffect(() => { api('/api/agencies').then((r) => { if (r.ok) setA((r.agencies || []).find((x) => String(x.id).toLowerCase() === String(agencyId).toLowerCase()) || (r.agencies || [])[0] || null); }); }, [agencyId]);
  if (!a) return <div className="muted">Loading…</div>;
  return <section className="card"><h2>Agency profile</h2><p className="muted" style={{ marginTop: 0 }}>The name, logo and location shown across the board and on TV displays.</p><AgencyForm agency={a} onSaved={(x) => { setA({ ...a, ...x }); onSaved && onSaved(); }} /></section>;
}
