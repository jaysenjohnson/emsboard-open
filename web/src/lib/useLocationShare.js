import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

// While this person is on shift, send their position to dispatch every 15 seconds (so their unit shows on the live map).
// Returns { on, blocked, secure }. Sharing stops by itself when the shift ends.
export default function useLocationShare(disabled = false) {
  const [st, setSt] = useState({ on: false, blocked: false });
  const r = useRef({ watch: null, timer: null, pos: null, last: 0 });
  useEffect(() => {
    if (disabled) return undefined;
    const R = r.current; let dead = false;
    const send = () => {
      if (!R.pos) return; R.last = Date.now(); const c = R.pos; const body = { lat: c.latitude, lng: c.longitude };
      if (c.accuracy != null) body.acc = c.accuracy; if (c.heading != null && !isNaN(c.heading)) body.hdg = c.heading; if (c.speed != null && !isNaN(c.speed)) body.spd = c.speed;
      api('/api/location', { method: 'POST', body }).then((d) => { if (d && d.ok && d.tracking === false) stop(); }).catch(() => {});
    };
    const drop = () => { if (R.watch !== null) { try { navigator.geolocation.clearWatch(R.watch); } catch {} R.watch = null; } clearInterval(R.timer); R.timer = null; };
    const stop = () => { drop(); R.pos = null; if (!dead) setSt({ on: false, blocked: false }); };
    const start = () => {
      if (R.watch !== null) return;
      if (!navigator.geolocation) return setSt({ on: true, blocked: true });
      setSt({ on: true, blocked: false });
      R.watch = navigator.geolocation.watchPosition(
        (p) => { R.pos = p.coords; setSt({ on: true, blocked: false }); if (Date.now() - R.last > 14000) send(); },
        (e) => { if (e && e.code === 1) { drop(); setSt({ on: true, blocked: true }); } },
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
      R.timer = setInterval(send, 15000);
    };
    const check = () => api('/api/location/status').then((d) => { if (dead) return; if (d && d.ok && d.onShift) start(); else if (R.watch !== null || R.timer) stop(); else setSt({ on: false, blocked: false }); }).catch(() => {});
    const first = setTimeout(check, 3000); const iv = setInterval(check, 60000);
    const vis = () => { if (!document.hidden) check(); }; document.addEventListener('visibilitychange', vis);
    return () => { dead = true; clearTimeout(first); clearInterval(iv); document.removeEventListener('visibilitychange', vis); drop(); };
  }, []);
  return { ...st, secure: window.isSecureContext };
}
