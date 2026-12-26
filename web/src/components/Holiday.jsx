import { useEffect, useRef } from 'react';
import { PARTICLES } from '../lib/holidays.js';

// Falling decorations plus a string of lights across the top of the TV wall display.
export default function Holiday({ name }) {
  const cfg = PARTICLES[name]; const cv = useRef(null);
  useEffect(() => {
    const c = cv.current; if (!c || !cfg) return;
    const ctx = c.getContext('2d'); const R = Math.random;
    const size = () => { c.width = window.innerWidth; c.height = window.innerHeight; };
    size(); window.addEventListener('resize', size);
    const leafCols = ['#d97706', '#ea580c', '#b45309', '#a16207', '#92400e', '#c2410c'], hallCols = ['#ff7518', '#ff9f1c', '#7c3aed', '#a855f7', '#22c55e', '#1a1a1a'];
    const count = cfg.kind === 'snow' ? 90 : cfg.kind === 'leaves' ? 55 : 45;
    const items = Array.from({ length: count }, () => {
      const p = { x: R() * c.width, y: R() * c.height, phase: R() * Math.PI * 2, drift: R() * 1.5, rot: R() * Math.PI * 2 };
      if (cfg.kind === 'snow') return { ...p, r: 1 + R() * 3.2, s: 0.4 + R() * 1.1, drift: R() * 1.2 };
      if (cfg.kind === 'leaves') return { ...p, r: 3 + R() * 4, s: 0.5 + R(), spin: (R() - 0.5) * 0.03, col: leafCols[Math.floor(R() * 6)] };
      return { ...p, r: 4 + R() * 6, s: 0.5 + R() * 1.1, spin: (R() - 0.5) * 0.04, col: hallCols[Math.floor(R() * 6)], bat: R() < 0.35 };
    });
    let raf;
    const tick = () => {
      ctx.clearRect(0, 0, c.width, c.height);
      for (const f of items) {
        f.y += f.s; f.phase += cfg.kind === 'snow' ? 0.01 : 0.012;
        if (f.y > c.height + 10) { f.y = -10; f.x = R() * c.width; }
        if (cfg.kind === 'snow') {
          f.x += Math.sin(f.phase) * f.drift * 0.4; ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill(); continue;
        }
        f.rot += f.spin; f.x += Math.sin(f.phase) * f.drift * 0.6;
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.fillStyle = f.col; ctx.beginPath();
        if (cfg.kind === 'leaves') ctx.ellipse(0, 0, f.r, f.r * 0.6, 0, 0, Math.PI * 2);
        else if (f.bat) {
          ctx.ellipse(0, 0, f.r, f.r * 0.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.beginPath();
          ctx.moveTo(-f.r, 0); ctx.lineTo(-f.r * 1.8, -f.r * 0.8); ctx.lineTo(-f.r * 0.5, -f.r * 0.3); ctx.lineTo(0, 0); ctx.lineTo(f.r * 0.5, -f.r * 0.3); ctx.lineTo(f.r * 1.8, -f.r * 0.8); ctx.lineTo(f.r, 0);
        } else { ctx.ellipse(0, 0, f.r, f.r * 0.85, 0, 0, Math.PI * 2); }
        ctx.fill();
        if (cfg.kind === 'spooky' && !f.bat) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(-1, -f.r * 0.9, 2, 4); }
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', size); };
  }, [cfg]);
  if (!cfg) return null;
  const n = Math.floor(window.innerWidth / 42);
  return (
    <>
      <canvas ref={cv} className="hol-fall" />
      <div className="hol-garland"><div className="wire" style={{ borderBottomColor: cfg.wire }} /><div className="lights">
        {Array.from({ length: n }, (_, i) => { const col = cfg.bulbs[i % 6]; return <div key={i} className="bulb" style={{ background: col, color: col, animationDelay: ((i * 37) % 160) / 100 + 's', animationDuration: 1.1 + ((i * 53) % 120) / 100 + 's' }} />; })}
      </div></div>
    </>
  );
}
