import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { api, getViewAs } from '../api.js';
import { endViewAs } from '../lib/viewAs.js';
import { roleLabel } from '../lib/perm.js';
import Icon from './Icons.jsx';
import Bell from './Bell.jsx';
import Account from './Account.jsx';
import AgencySwitcher from './AgencySwitcher.jsx';
import { logoSrc } from './AgencyForm.jsx';
import useLocationShare from '../lib/useLocationShare.js';
import { NAV_GROUPS, NAV_BOTTOM, TABS } from '../lib/nav.js';

export function useRequestCount() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    const load = async () => { try { const r = await api('/api/shift-requests'); if (live && r.ok) setN((r.forMe || []).length + (r.toApprove || []).length); } catch {} };
    load(); const t = setInterval(load, 60000); window.addEventListener('requests-changed', load);
    return () => { live = false; clearInterval(t); window.removeEventListener('requests-changed', load); };
  }, []);
  return n;
}

function MessagesButton() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    const load = async () => { try { const r = await api('/api/messages/conversations'); if (live && r.ok) setN((r.conversations || []).reduce((a, c) => a + (c.unread || 0), 0)); } catch {} };
    load(); const t = setInterval(load, 30000);
    return () => { live = false; clearInterval(t); };
  }, []);
  return (
    <NavLink to="/messages" className={({ isActive }) => 'hbtn icon' + (isActive ? ' on' : '')} title="Messages" aria-label="Messages">
      <Icon name="message" />{n > 0 && <span className="badge">{n > 9 ? '9+' : n}</span>}
    </NavLink>
  );
}

const sysDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
function useTheme() {
  // pref: 'device' | 'light' | 'dark'. The saved choice lives in the database (per user), with an agency default for people who never chose.
  const cached = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
  const [pref, setPref] = useState(() => cached('emsboard_theme_pref', ''));
  const [agencyDef, setAgencyDef] = useState(() => cached('emsboard_theme_agency', 'device'));
  const [sys, setSys] = useState(sysDark());
  const mode = pref || agencyDef;
  const isDark = mode === 'dark' || (mode !== 'light' && sys);
  useEffect(() => { const mq = matchMedia('(prefers-color-scheme: dark)'); const f = () => setSys(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, []);
  useEffect(() => { document.documentElement.dataset.theme = isDark ? 'dark' : 'light'; }, [isDark]);
  useEffect(() => {
    api('/api/theme').then((r) => {
      if (!r || !r.ok) return;
      const p = r.theme || '', a = r.agencyDefault || 'device';
      setPref(p); setAgencyDef(a);
      try { localStorage.setItem('emsboard_theme_pref', p); localStorage.setItem('emsboard_theme_agency', a); } catch {}
    }).catch(() => {});
  }, []);
  const choose = (t) => { setPref(t); try { localStorage.setItem('emsboard_theme_pref', t); } catch {} api('/api/theme', { method: 'PUT', body: { theme: t } }).catch(() => {}); };
  return { mode, pref: mode, isDark, choose };
}

function WeatherBanner() {
  const [alert, setAlert] = useState(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const d = await api('/api/weather-alerts');
        const seen = (id) => { try { return !!localStorage.getItem('als_dismissed_weather_' + id); } catch { return false; } };
        const a = (d.alerts || []).find((x) => !seen(x.id));
        if (live) setAlert(a || null);
      } catch {}
    };
    load(); const t = setInterval(load, 60000);
    return () => { live = false; clearInterval(t); };
  }, []);
  if (!alert) return null;
  const until = alert.expires ? ' • Until ' + new Date(alert.expires).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const dismiss = () => { try { localStorage.setItem('als_dismissed_weather_' + alert.id, '1'); } catch {} setAlert(null); };
  return (
    <div className="banner" role="alert">
      <div><b>⚠ {alert.event || 'Weather alert'}{alert.severity ? ' • ' + alert.severity : ''}</b><span>{(alert.headline || '') + until}</span></div>
      <button onClick={dismiss} title="Dismiss for me only" aria-label="Dismiss">✕</button>
    </div>
  );
}

function TabBar({ reqCount }) {
  const { pathname } = useLocation();
  const inTabs = TABS.some((t) => (t.end ? pathname === t.to : pathname.startsWith(t.to)));
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => 'tbi' + (isActive ? ' on' : '')}>
          <span className="tbi-i"><Icon name={t.icon} />{t.badge && reqCount > 0 && <span className="badge">{reqCount > 9 ? '9+' : reqCount}</span>}</span>
          <span className="tbi-l">{t.label}</span>
        </NavLink>
      ))}
      <NavLink to="/menu" className={'tbi' + (!inTabs ? ' on' : '')}>
        <span className="tbi-i"><Icon name="menu" /></span><span className="tbi-l">Menu</span>
      </NavLink>
    </nav>
  );
}

export default function Shell({ user, agency, onLogout }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const theme = useTheme();
  const reqCount = useRequestCount();
  const va = getViewAs();
  const loc = useLocationShare(!!va);
  return (
    <div className="app">
      {va && <div className="va-bar" role="status"><span>Viewing as <b>{va.name}</b> ({roleLabel(va.role)}) · read-only preview</span><button onClick={endViewAs}>Exit preview</button></div>}
      <WeatherBanner />
      <header className="header">
        <button className="hbtn icon menu-btn" onClick={() => setOpen(!open)} aria-label="Menu"><Icon name="menu" /></button>
        <div className="brand">
          {agency?.logo ? <img src={agency.logo} alt="" /> : null}
          <div>{user.parent && <div className="par">{user.parent.logo ? <img src={logoSrc(user.parent.logo)} alt="" /> : null}<span>{user.parent.name}</span></div>}<div className="t">{agency?.shortName || agency?.name || 'EMSBoard'}</div><div className="s">Dispatch · Operations{agency?.city ? ' · ' + agency.city : ''}</div></div>
        </div>
        <div className="grow" />
        <AgencySwitcher user={user} />
        {loc.on && <span className={'loc-badge' + (loc.blocked ? ' bad' : '')} title="Your location is shared with dispatch while you are on shift">{loc.blocked ? '📍 Blocked' : '📍 Live'}</span>}
        <MessagesButton />
        <Bell />
        <Account user={user} onLogout={onLogout} theme={theme} />
      </header>
      {loc.on && (loc.blocked || !loc.secure) && <div className="loc-notice">{loc.secure ? 'Location is blocked for this site. You are on shift, but dispatch cannot see your unit. Allow location in your browser or phone settings.' : 'Location needs a secure (https) connection, so your unit cannot be shown to dispatch from this address.'}</div>}
      <div className="body">
        {open && <div className="scrim" onClick={() => setOpen(false)} />}
        <nav className={'sidebar' + (open ? ' open' : '')}>
          {NAV_GROUPS.map((g) => (
            <div key={g.label} className="nav-g">
              <div className="nav-h">{g.label}</div>
              {g.items.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => 'navlink' + (isActive ? ' active' : '')} onClick={() => setOpen(false)}>
                  <Icon name={n.icon} />{n.label}{n.badge && reqCount > 0 && <span className="badge nav-badge">{reqCount}</span>}
                </NavLink>
              ))}
            </div>
          ))}
          <div className="sp" />
          {NAV_BOTTOM.filter((n) => (!n.platform || user.isSuperAdmin) && (!n.parent || user.parentAdminOf)).map((n) => (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => 'navlink' + (isActive ? ' active' : '')} onClick={() => setOpen(false)}>
              <Icon name={n.icon} />{n.label}
            </NavLink>
          ))}
        </nav>
        <main className={'main' + (pathname === '/map' ? ' main-map' : '')}><Suspense fallback={<div className="muted" style={{ padding: 24 }}>Loading…</div>}><Outlet context={{ reqCount }} /></Suspense></main>
      </div>
      <TabBar reqCount={reqCount} />
    </div>
  );
}
