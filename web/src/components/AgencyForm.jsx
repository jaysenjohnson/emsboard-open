import { useEffect, useRef, useState } from 'react';
import { api, apiForm } from '../api.js';

export const logoSrc = (l) => (!l ? '' : /^(https?:)?\/\//.test(l) || l.startsWith('/') ? l : '/' + l);

// Edit an agency's name, branding, weather location and logo. Used by agency admins (their own agency) and by the platform page.
export default function AgencyForm({ agency, onSaved }) {
  const [f, setF] = useState(null); const [msg, setMsg] = useState(''); const [q, setQ] = useState(''); const [hits, setHits] = useState([]); const [wx, setWx] = useState(null); const file = useRef(null);
  useEffect(() => { setF({ name: agency.name || '', shortName: agency.shortName || '', fullName: agency.fullName || '', city: agency.city || '', state: agency.state || '', tagline: agency.tagline || '', primary: agency.primary || '#C1272D', accent: agency.accent || '#FFD100', logo: agency.logo || '' }); setWx(null); setQ(''); setHits([]); setMsg(''); }, [agency.id]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => { const r = await api('/api/geocode?q=' + encodeURIComponent(q.trim())); setHits(r.results || []); }, 350);
    return () => clearTimeout(t);
  }, [q]);
  if (!f) return null;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const pick = (x) => { setWx({ state: x.state, weatherLabel: x.label, weatherLat: x.lat, weatherLon: x.lon, timezone: x.timezone }); setF({ ...f, city: x.city.toUpperCase(), state: x.state }); setQ(''); setHits([]); };
  async function save() {
    const body = { ...f, ...(wx || {}) };
    const r = await api('/api/agencies/' + encodeURIComponent(agency.id), { method: 'PUT', body });
    setMsg(r.ok ? 'Saved' : r.msg || 'Could not save'); if (r.ok) { setWx(null); onSaved && onSaved(r.agency); }
  }
  async function upload(file0) {
    if (!file0) return; const fd = new FormData(); fd.append('logo', file0);
    const r = await apiForm('/api/agencies/' + encodeURIComponent(agency.id) + '/logo', fd);
    setMsg(r.ok ? 'Logo updated' : r.msg || 'Upload failed'); if (r.ok) { setF({ ...f, logo: r.logo }); onSaved && onSaved(r.agency); }
  }
  async function dropLogo() { const r = await api('/api/agencies/' + encodeURIComponent(agency.id) + '/logo', { method: 'DELETE' }); setMsg(r.ok ? 'Logo removed' : r.msg || 'Failed'); if (r.ok) { setF({ ...f, logo: '' }); onSaved && onSaved({ ...agency, logo: '' }); } }
  return (
    <div>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        {f.logo ? <img src={logoSrc(f.logo)} alt="" style={{ height: 56, maxWidth: 160, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 4, border: '1px solid var(--border)' }} /> : <div className="muted">No logo</div>}
        <button className="ghost" onClick={() => file.current.click()}>{f.logo ? 'Change logo' : 'Upload logo'}</button>
        {f.logo && <button className="ghost" onClick={dropLogo}>Remove logo</button>}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const x = e.target.files[0]; e.target.value = ''; upload(x); }} />
        <span className="muted small">PNG, JPG or WebP, up to 2 MB</span>
      </div>
      <div className="form-grid">
        <label>Agency name<input className="f" value={f.name} onChange={set('name')} /></label>
        <label>Short name (header)<input className="f" maxLength={10} value={f.shortName} onChange={set('shortName')} /></label>
        <label>Full legal name<input className="f" value={f.fullName} onChange={set('fullName')} /></label>
        <label>Tagline<input className="f" value={f.tagline} onChange={set('tagline')} /></label>
        <label>City<input className="f" value={f.city} onChange={set('city')} /></label>
        <label>State<input className="f" value={f.state} onChange={set('state')} /></label>
        <label>Primary colour<input className="f" type="color" value={f.primary} onChange={set('primary')} /></label>
        <label>Accent colour<input className="f" type="color" value={f.accent} onChange={set('accent')} /></label>
      </div>
      <div className="link-form">
        <b>Weather and alerts location</b>
        <div className="muted small">{wx ? 'Will use ' + wx.weatherLabel + ' (' + wx.timezone + ') after you save.' : agency.weatherLabel ? 'Now: ' + agency.weatherLabel : 'Not set yet.'}</div>
        <input className="f" placeholder="Search for a city" value={q} onChange={(e) => setQ(e.target.value)} />
        {hits.map((x, i) => <button type="button" className="ghost" key={i} style={{ display: 'block', textAlign: 'left', width: '100%', marginTop: 4 }} onClick={() => pick(x)}>{x.label}</button>)}
      </div>
      <div style={{ marginTop: 10 }}><button className="btn sm" onClick={save}>Save</button> <span className="muted">{msg}</span></div>
    </div>
  );
}
