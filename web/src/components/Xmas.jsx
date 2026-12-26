import { useEffect, useRef } from 'react';

// Christmas decorations for the TV wall display: falling snow plus a string of lights.
// Shown only 1 Dec - 2 Jan, and only when the agency has holiday themes and Christmas turned on in Settings.
export function xmasActive(themes, now = new Date()) {
  const t = themes || {};
  if (t.enabled === false || t.christmas === false) return false;
  const m = now.getMonth(), d = now.getDate();
  return m === 11 || (m === 0 && d <= 2);
}

const COLORS = ['#ff2d2d', '#22c55e', '#ffd93d', '#38bdf8', '#ff7ed6', '#ff9f1c'];

export default function Xmas() {
  const cv = useRef(null);
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const ctx = c.getContext('2d');
    const size = () => { c.width = window.innerWidth; c.height = window.innerHeight; };
    size(); window.addEventListener('resize', size);
    const flakes = Array.from({ length: 90 }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, r: 1 + Math.random() * 3.2, s: 0.4 + Math.random() * 1.1, drift: Math.random() * 1.2, phase: Math.random() * Math.PI * 2 }));
    let raf;
    const tick = () => {
      ctx.clearRect(0, 0, c.width, c.height); ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const f of flakes) {
        f.y += f.s; f.phase += 0.01; f.x += Math.sin(f.phase) * f.drift * 0.4;
        if (f.y > c.height + 5) { f.y = -5; f.x = Math.random() * c.width; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, []);
  const n = Math.floor(window.innerWidth / 42);
  return (
    <>
      <canvas ref={cv} className="xmas-snow" />
      <div className="xmas-garland"><div className="wire" /><div className="lights">
        {Array.from({ length: n }, (_, i) => <div key={i} className="bulb" style={{ background: COLORS[i % 6], color: COLORS[i % 6], animationDelay: ((i * 37) % 160) / 100 + 's', animationDuration: 1.1 + ((i * 53) % 120) / 100 + 's' }} />)}
      </div></div>
    </>
  );
}
