import { useState } from 'react';
import { Link } from 'react-router-dom';
import { isNight } from '../lib/shifts.js';

// Units short of their minimum crew. One list, used by the Dashboard card and the Dispatch page.
export const gapSplit = (gaps) => { const none = gaps.filter((g) => !g.members.length).length; return { none, short: gaps.length - none }; };
const worstFirst = (a, b) => (a.members.length ? 1 : 0) - (b.members.length ? 1 : 0) || b.needs - a.needs || String(a.unit).localeCompare(String(b.unit), undefined, { numeric: true });

export default function GapPanel({ gaps }) {
  const [f, setF] = useState('all');
  const list = gaps.filter((g) => f === 'all' || (f === 'night') === isNight(g.time)).sort(worstFirst);
  return (
    <section className="gap-panel" id="gap-panel">
      <div className="gp-h">
        <b>Units that need crew</b><span className="muted small">Worst first</span>
        <div className="seg" role="group" aria-label="Shift">
          {[['all', 'All'], ['day', 'Day'], ['night', 'Night']].map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} aria-pressed={f === k} onClick={() => setF(k)}>{l}</button>)}
        </div>
      </div>
      <div className="gp-list">
        {list.length ? list.map((g) => (
          <div className="gp-row" key={g.key}>
            <b>{g.unit}</b>
            <span className="muted">{g.time} {isNight(g.time) ? '🌙' : '☀️'}</span>
            <span className={'gp-tag ' + (g.members.length ? 'short' : 'none')}>{g.members.length ? 'Needs ' + g.needs + ' more' : 'No crew'}</span>
          </div>
        )) : <div className="empty">None for this shift</div>}
      </div>
      <div className="gp-f"><span className="muted small">Showing {list.length} of {gaps.length}</span><Link to="/shifts" className="gp-link">Open in Shifts &amp; Crew →</Link></div>
    </section>
  );
}
