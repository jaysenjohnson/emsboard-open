import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icons.jsx';

// One date picker for the whole app. Same on every phone and browser, with Clear and Today buttons that always work.
// Value is 'YYYY-MM-DD' (or ''). onChange gets { target: { value } } so it drops in where <input type="date"> was.
const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
const todayStr = () => { const t = new Date(); return ymd(t.getFullYear(), t.getMonth(), t.getDate()); };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const nice = (v) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); };

export default function DateInput({ value, defaultValue, onChange, className = 'f', disabled, placeholder = 'Select date', required, ...rest }) {
  const [inner, setInner] = useState(defaultValue || '');
  const val = value !== undefined ? value : inner;
  const [open, setOpen] = useState(false);
  const seed = (val || todayStr()).split('-').map(Number);
  const [view, setView] = useState({ y: seed[0], m: seed[1] - 1 });
  const show = () => { if (disabled) return; const s = (val || todayStr()).split('-').map(Number); setView({ y: s[0], m: s[1] - 1 }); setOpen(true); };
  const pick = (v) => { setInner(v); onChange && onChange({ target: { value: v } }); setOpen(false); };
  useEffect(() => {
    if (!open) return;
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    document.addEventListener('keydown', k, true); return () => document.removeEventListener('keydown', k, true);
  }, [open]);
  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const step = (n) => { const d = new Date(view.y, view.m + n, 1); setView({ y: d.getFullYear(), m: d.getMonth() }); };
  const today = todayStr();
  return (
    <>
      <button type="button" className={className + ' dateinput'} onClick={show} disabled={disabled} {...rest}>
        <span className={val ? '' : 'ph'}>{val ? nice(val) : placeholder}</span><Icon name="calendar" />
      </button>
      {open && createPortal(
        <div className="dp-bg" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="dp" role="dialog" aria-label="Choose a date">
            <div className="dp-nav">
              <button type="button" className="ghost" onClick={() => step(-1)} aria-label="Previous month">‹</button>
              <b>{MONTHS[view.m]} {view.y}</b>
              <button type="button" className="ghost" onClick={() => step(1)} aria-label="Next month">›</button>
            </div>
            <div className="dp-grid dp-dow">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((x, i) => <span key={i}>{x}</span>)}</div>
            <div className="dp-grid">
              {cells.map((d, i) => {
                if (!d) return <span key={i} />;
                const v = ymd(view.y, view.m, d);
                return <button type="button" key={i} className={'dp-day' + (v === val ? ' sel' : '') + (v === today ? ' today' : '')} onClick={() => pick(v)}>{d}</button>;
              })}
            </div>
            <div className="dp-foot">
              {!required && <button type="button" className="ghost" onClick={() => pick('')}>Clear</button>}
              <button type="button" className="ghost" onClick={() => pick(today)}>Today</button>
              <button type="button" className="ghost" onClick={() => setOpen(false)}>Close</button>
            </div>
          </div>
        </div>, document.body)}
    </>
  );
}
