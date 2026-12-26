import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { summarize, shiftPhase, isNight, needsText } from '../lib/shifts.js';
import GapPanel, { gapSplit } from '../components/GapPanel.jsx';
import { can } from '../lib/perm.js';

function usePoll(fn, ms) {
  useEffect(() => { let live = true; const run = () => fn(() => live); run(); const t = setInterval(run, ms); return () => { live = false; clearInterval(t); }; }, []); // eslint-disable-line
}

function Stat({ label, value, sub, tone, onClick, open, panel }) {
  const inner = <><div className="l">{label}{onClick && <span className="chev" aria-hidden="true">{open ? '▴' : '▾'}</span>}</div><div className="v">{value}</div><div className={'s ' + (tone || 'muted')}>{sub}</div></>;
  return onClick ? <button className={'stat click ' + (tone || '')} onClick={onClick} aria-expanded={!!open} aria-controls={panel}>{inner}</button> : <div className="stat">{inner}</div>;
}

function UnitRow({ g, tz, wc }) {
  const phase = shiftPhase(g, tz);
  return (
    <div className={'unit' + (wc ? ' wc' : '')}>
      <span className="u">{g.unit}</span>
      <div className="c">
        {g.members.length ? g.members.map((m) => <div key={m.id}>{m.crew}{m.crewRole ? <span className="muted"> ({m.crewRole})</span> : null}</div>)
          : null}
        {g.needs > 0 && <div className="open">{needsText(g)}</div>}
        <div className="t">{g.time} · {isNight(g.time) ? '🌙' : '☀️'}</div>
      </div>
      {phase && <span className={'pill ' + phase}>{phase === 'on' ? 'ON NOW' : 'INCOMING'}</span>}
    </div>
  );
}

export default function Dashboard({ agency, user }) {
  const tz = agency?.timezone || 'America/Los_Angeles';
  const [d, setD] = useState(null); const [inc, setInc] = useState(null); const [err, setErr] = useState(''); const [gapOpen, setGapOpen] = useState(false);
  usePoll(async (live) => { try { const r = await api('/api/dashboard'); if (live() && r.ok) { setD(r); setErr(''); } } catch (e) { if (live()) setErr(e.message); } }, 30000);
  usePoll(async (live) => { try { const r = await api('/api/incidents'); if (live() && r.ok) setInc(r.incidents || []); } catch {} }, 30000);

  const s = useMemo(() => (d ? summarize(d, tz) : null), [d, tz]);
  if (!s) return <div className="muted">{err || 'Loading…'}</div>;

  const openInc = inc ? inc.filter((x) => !/resolved|closed/i.test(x.status || '')).length : null;
  const newInc = inc ? inc.filter((x) => /^new$/i.test(x.status || '')).length : 0;
  const c = s.counts;
  const upcoming = (d.events || []).filter((e) => e.date > s.date).slice(0, 5);
  const todayEv = (d.events || []).filter((e) => e.date === s.date);
  const wx = d.weather || {};

  const sm = d.safetyMessage;
  return (
    <>
      {sm?.text ? <div className={'safety-now ' + sm.level}><b>Safety message ({sm.level})</b> {sm.text}</div> : null}
      <div className="stats">
        <Stat label="Units on shift" value={s.units.length} sub={<>{new Set(s.amb.map((g) => g.unit)).size} ambulance · {new Set(s.wc.map((g) => g.unit)).size} wheelchair{s.incoming ? ' · ' + s.incoming + ' later' : ''}</>} />
        <Stat label="Available now" value={s.avail} sub={[s.busy ? s.busy + ' on a call' : '', c.LUNCH ? c.LUNCH + ' at lunch' : '', c.OUT_OF_SERVICE ? c.OUT_OF_SERVICE + ' out of service' : ''].filter(Boolean).join(' · ') || 'None on a call'} />
        <Stat label={can(user, 'dispatch.manage') ? 'Open incidents' : 'My open reports'} value={openInc ?? '–'} sub={newInc ? newInc + ' new, awaiting review' : openInc ? 'All in review' : 'None open'} tone={newInc ? 'warn' : 'ok'} />
        {s.gaps.length
          ? <Stat label="Crew gaps" value={s.gaps.length} tone="bad" onClick={() => setGapOpen(!gapOpen)} open={gapOpen} panel="gap-panel" sub={<><b>{gapSplit(s.gaps).none}</b> no crew · <b>{gapSplit(s.gaps).short}</b> short</>} />
          : <Stat label="Crew gaps" value="None" sub="Every shift is crewed" tone="ok" />}
      </div>
      {gapOpen && s.gaps.length > 0 && <GapPanel gaps={s.gaps} />}

      <div className="dash">
        <section className="card">
          <h2>Daily crew assignments <span className="n">{s.date}</span></h2>
          <div className="crew-h">🚑 Ambulance crews ({s.amb.length})</div>
          <div className="crew-grid">{s.amb.length ? s.amb.map((g) => <UnitRow key={g.key} g={g} tz={tz} />) : <div className="empty">No ambulance crews</div>}</div>
          <div className="crew-h">♿ Wheelchair drivers ({s.wc.length})</div>
          <div className="crew-grid">{s.wc.length ? s.wc.map((g) => <UnitRow key={g.key} g={g} tz={tz} wc />) : <div className="empty">No wheelchair drivers</div>}</div>
        </section>

        <div className="stack">
          <section className="card">
            <h2>Today's events</h2>
            {todayEv.length ? todayEv.map((e) => <div className="ev" key={e.id}><b>{e.title}</b><br /><small>{e.time} · {e.type}</small></div>) : <div className="empty">No events today</div>}
          </section>
          <section className="card">
            <h2>Upcoming events</h2>
            {upcoming.length ? upcoming.map((e) => <div className="ev" key={e.id}><b>{e.title}</b><br /><small>{e.date} {e.time}</small></div>) : <div className="empty">No upcoming events</div>}
          </section>
          <section className="card wx">
            <h2>{agency?.weatherLabel || 'Local'} weather</h2>
            <div><span className="big">{wx.temp != null ? wx.temp + '°F' : '–'}</span> <span className="muted">{wx.condition}</span></div>
            <table><tbody>
              {wx.details ? <tr><td>Details</td><td>{wx.details}</td></tr> : null}
              <tr><td>AQI</td><td>{wx.aqi != null ? wx.aqi + ' – ' : ''}{wx.aqiLabel}</td></tr>
            </tbody></table>
          </section>
        </div>
      </div>

      <section className="card" style={{ marginTop: 'var(--gap)' }}>
        <h2>Road conditions</h2>
        <div className="roads">
          {(d.passes || []).length ? d.passes.map((p) => (
            <div className={'road ' + p.status} key={p.name}>
              <b>{p.name}</b> <span className={'pill ' + p.status}>{p.status}</span>
              <p>{p.description}</p>
              {p.source ? <p style={{ fontSize: 12 }}>{p.source}</p> : null}
            </div>
          )) : <div className="empty">No road data</div>}
        </div>
        {d.roadSite ? <p style={{ marginBottom: 0 }}><a href={d.roadSite.url || d.roadSite} target="_blank" rel="noreferrer">Official road conditions →</a></p> : null}
      </section>
    </>
  );
}
