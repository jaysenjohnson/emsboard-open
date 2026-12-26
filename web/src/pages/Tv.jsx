import { useEffect, useMemo, useState } from 'react';
import Holiday from '../components/Holiday.jsx';
import { activeHoliday, ACCENTS, PARTICLES } from '../lib/holidays.js';
import { summarize, shiftPhase, STATUS_LABEL, nowParts, prettyDate } from '../lib/shifts.js';
import { getToken } from '../api.js';

// Wall display. Signs in with a TV key from the URL (?key=tvk_...), so it never touches a person's own login.
const params = new URLSearchParams(window.location.search);
const KEY = params.get('key') || '';
const get = async (path) => {
  const tok = KEY || getToken();
  const r = await fetch(path, { headers: tok ? { Authorization: 'Bearer ' + tok } : {} });
  if (r.status === 401) throw new Error('auth');
  return r.json();
};
const tone = (st) => (st === 'OUT_OF_SERVICE' ? 'bad' : st === 'AVAILABLE' ? 'ok' : st === 'INCOMING' || st === 'LUNCH' || st === 'OFF_DUTY' ? 'muted' : 'info');

function Clock({ tz }) {
  const [n, setN] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setN(new Date()), 1000); return () => clearInterval(t); }, []);
  return (
    <div className="tv-clock">
      <div className="tv-time">{n.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })}</div>
      <div className="tv-date">{n.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' })}</div>
    </div>
  );
}

function UnitCard({ g, tz, status }) {
  const st = status || 'AVAILABLE';
  const phase = shiftPhase(g, tz);
  const label = st === 'AVAILABLE' && phase === 'incoming' ? 'INCOMING' : st;
  return (
    <div className={'tv-unit ' + tone(label)}>
      <div className="tv-uh"><b>{g.unit}</b><span className={'tv-badge ' + tone(label)}>{STATUS_LABEL[label] || label}</span></div>
      {g.members.length ? g.members.map((m) => <div className="tv-crew" key={m.id}>{m.crew}{m.crewRole ? <span> ({m.crewRole})</span> : null}</div>) : null}
      {g.needs > 0 && <div className="tv-crew open">{g.members.length ? 'OPEN: needs ' + g.needs + ' more' : 'OPEN: needs crew'}</div>}
      <div className="tv-time-r">{g.time}</div>
    </div>
  );
}

export default function Tv() {
  const [d, setD] = useState(null); const [ag, setAg] = useState({}); const [alerts, setAlerts] = useState([]); const [themes, setThemes] = useState(null); const [err, setErr] = useState('');
  useEffect(() => {
    document.documentElement.dataset.theme = params.get('theme') === 'light' ? 'light' : 'dark';
    let live = true;
    const run = async () => {
      try {
        const [a, b, c, h] = await Promise.all([get('/api/dashboard'), get('/api/agency'), get('/api/weather-alerts').catch(() => ({})), get('/api/holiday-themes').catch(() => ({}))]);
        if (!live) return;
        if (a.ok) { setD(a); setErr(''); } else setErr(a.msg || 'No data');
        if (b && (b.name || b.timezone)) setAg(b);
        setAlerts((c && c.alerts) || []); if (h && h.holidayThemes) setThemes(h.holidayThemes);
      } catch (e) { if (live) setErr(e.message === 'auth' ? 'This display is not authorised. Ask an admin for a new link.' : 'Reconnecting…'); }
    };
    run(); const t = setInterval(run, 20000); return () => { live = false; clearInterval(t); };
  }, []);
  const tz = ag.timezone || 'America/Los_Angeles';
  const s = useMemo(() => (d ? summarize(d, tz) : null), [d, tz]);
  if (!s) return <div className="tv"><div className="tv-wait">{err || 'Loading…'}</div></div>;
  const us = d.unitStatuses || {}; const wx = d.weather || {}; const sm = d.safetyMessage;
  const today = nowParts(tz).date;
  const events = (d.events || []).filter((e) => e.date >= today).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 6);
  const total = s.amb.length + s.wc.length;
  const cols = total <= 6 ? 3 : total <= 12 ? 4 : total <= 20 ? 6 : 8;
  const many = total > 12;
  const hol = activeHoliday(themes);
  return (
    <div className={'tv' + (many ? ' dense' : '') + (PARTICLES[hol] ? ' hol-pad' : '') + (ACCENTS[hol] ? ' hol-accent' : '')} style={{ '--cols': cols, ...(ACCENTS[hol] ? { '--theme-accent': ACCENTS[hol] } : {}) }}>
      {PARTICLES[hol] && <Holiday name={hol} />}
      <header className="tv-head">
        <div className="tv-brand">{ag.logo ? <img src={ag.logo} alt="" /> : null}<div><b>{ag.shortName || ag.name || 'EMSBoard'}</b><span>{('Dispatch · Operations' + (ag.city ? ' · ' + ag.city : '')).toUpperCase()}</span></div></div>
        {err && <span className="tv-err">{err}</span>}
        <Clock tz={tz} />
      </header>
      {sm?.text ? <div className={'tv-safety ' + sm.level}><b>SAFETY ({sm.level})</b> {sm.text}</div> : null}
      {alerts.slice(0, 2).map((a, i) => <div className="tv-safety WARNING" key={i}><b>WEATHER</b> {a.event || a.headline || a.title}</div>)}
      {s.gaps.length > 0 && <div className="tv-safety ALERT"><b>CREW GAP</b> {s.gaps.map((g) => g.unit).join(', ')} need crew</div>}
      <div className="tv-body">
        <main className="tv-main">
          <h2>🚑 Ambulances <small>{s.amb.length}</small></h2>
          <div className="tv-grid">{s.amb.length ? s.amb.map((g) => <UnitCard key={g.key} g={g} tz={tz} status={(us[g.unit] || {}).status} />) : <div className="tv-empty">No ambulance crews today</div>}</div>
          <h2>♿ Wheelchair <small>{s.wc.length}</small></h2>
          <div className="tv-grid">{s.wc.length ? s.wc.map((g) => <UnitCard key={g.key} g={g} tz={tz} status={(us[g.unit] || {}).status} />) : <div className="tv-empty">No wheelchair drivers today</div>}</div>
        </main>
        <aside className="tv-side">
          <section><h2>Weather</h2><div className="tv-wx"><span>{wx.temp != null ? wx.temp + '°' : '–'}</span><em>{wx.condition}</em></div><div className="tv-sub">{wx.aqi != null ? 'AQI ' + wx.aqi + ' · ' : ''}{wx.aqiLabel}</div></section>
          <section><h2>Events</h2>{events.length ? events.map((e) => <div className="tv-ev" key={e.id}><b>{e.title}</b><span>{e.date === today ? 'Today' : prettyDate(e.date)} · {e.time}</span></div>) : <div className="tv-empty">Nothing scheduled</div>}</section>
          <section><h2>Roads</h2>{(d.passes || []).length ? d.passes.slice(0, 8).map((p) => <div className="tv-road" key={p.name}><span>{p.name}</span><i className={'tv-badge ' + (p.status === 'open' ? 'ok' : p.status === 'closed' ? 'bad' : 'info')}>{p.status}</i></div>) : <div className="tv-empty">No road data</div>}</section>
        </aside>
      </div>
    </div>
  );
}
