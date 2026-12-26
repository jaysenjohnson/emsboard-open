import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../api.js';

// Marker icons are drawn as plain labels, so Leaflet's image icons are not needed.
const pin = (unit) => L.divIcon({ className: 'lm-pin-wrap', html: '<div class="lm-pin"></div>', iconSize: [56, 28], iconAnchor: [28, 14] });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export default function LiveMap() {
  const el = useRef(null); const map = useRef(null); const marks = useRef({}); const fitted = useRef(false);
  const [units, setUnits] = useState([]); const [err, setErr] = useState(''); const [cfg, setCfg] = useState(null);
  useEffect(() => { api('/api/location/config').then((c) => c.ok && setCfg(c)); }, []);
  useEffect(() => {
    if (!cfg || !el.current) return;
    const m = L.map(el.current).setView([39.5, -98.35], 4);
    L.tileLayer(cfg.tileUrl, { attribution: cfg.attribution || '', maxZoom: 19, referrerPolicy: 'origin' }).addTo(m);
    map.current = m; setTimeout(() => m.invalidateSize(), 200);
    return () => { m.remove(); map.current = null; marks.current = {}; fitted.current = false; };
  }, [cfg]);
  useEffect(() => {
    let live = true;
    const load = async () => { try { const r = await api('/api/location/units'); if (live && r.ok) { setUnits(r.units || []); setErr(''); } else if (live) setErr(r.msg || 'Could not load positions'); } catch { if (live) setErr('Reconnecting…'); } };
    load(); const t = setInterval(load, 10000); return () => { live = false; clearInterval(t); };
  }, []);
  useEffect(() => {
    const m = map.current; if (!m) return;
    const seen = {}; const pts = [];
    units.forEach((u) => {
      seen[u.unit] = 1; pts.push([u.lat, u.lng]);
      const html = '<b>Unit ' + esc(u.unit) + '</b><br>' + esc((u.crew || []).join(', ')) + '<br><span style="color:#667">updated ' + u.ageSec + 's ago' + (u.acc ? ' · ±' + Math.round(u.acc) + ' m' : '') + '</span>';
      let k = marks.current[u.unit];
      if (k) { k.setLatLng([u.lat, u.lng]); k.getPopup().setContent(html); }
      else { k = L.marker([u.lat, u.lng], { icon: pin(u.unit) }).addTo(m).bindPopup(html); k.getElement()?.querySelector('.lm-pin')?.replaceChildren(document.createTextNode(String(u.unit))); marks.current[u.unit] = k; }
      const lbl = k.getElement()?.querySelector('.lm-pin'); if (lbl && lbl.textContent !== String(u.unit)) lbl.textContent = String(u.unit);
    });
    Object.keys(marks.current).forEach((k) => { if (!seen[k]) { m.removeLayer(marks.current[k]); delete marks.current[k]; } });
    if (pts.length && !fitted.current) { fitted.current = true; if (pts.length === 1) m.setView(pts[0], 14); else m.fitBounds(pts, { padding: [40, 40], maxZoom: 15 }); }
  }, [units, cfg]);
  return (
    <>
      <div className="page-head"><h1 className="page-title" style={{ margin: 0 }}>Live map</h1></div>
      <div className="muted" style={{ marginBottom: 8 }}>{err || (units.length ? units.length + ' unit' + (units.length > 1 ? 's' : '') + ' on shift sharing location' : 'No units are sharing location right now')}</div>
      <div ref={el} className="lm-map" />
    </>
  );
}
