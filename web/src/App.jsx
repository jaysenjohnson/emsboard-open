import { lazy, useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { api, getToken, setToken, setAuthLostHandler } from './api.js';
import Login from './components/Login.jsx';
import MenuPage from './components/MenuPage.jsx';
import Shell from './components/Shell.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Placeholder from './pages/Placeholder.jsx';

// Pages load when they are first opened, so the first screen is quick and no single file is huge.
const Shifts = lazy(() => import('./pages/Shifts.jsx'));
const Requests = lazy(() => import('./pages/Requests.jsx'));
const Dispatch = lazy(() => import('./pages/Dispatch.jsx'));
const Safety = lazy(() => import('./pages/Safety.jsx'));
const Calendar = lazy(() => import('./pages/Calendar.jsx'));
const Fleet = lazy(() => import('./pages/Fleet.jsx'));
const Training = lazy(() => import('./pages/Training.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Tv = lazy(() => import('./pages/Tv.jsx'));
const Messages = lazy(() => import('./pages/Messages.jsx'));
const People = lazy(() => import('./pages/People.jsx'));
const LiveMap = lazy(() => import('./pages/LiveMap.jsx'));
const Platform = lazy(() => import('./pages/Platform.jsx'));
const Parent = lazy(() => import('./pages/Parent.jsx'));
const RequestAccess = lazy(() => import('./pages/RequestAccess.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));

export default function App() {
  const isTv = window.location.pathname.replace(/\/+$/, '').endsWith('/tv');
  const [session, setSession] = useState(undefined); // undefined = checking, null = signed out
  useEffect(() => {
    if (isTv) return;
    setAuthLostHandler(() => { setToken(''); setSession(null); });
    if (!getToken()) { setSession(null); return; }
    (async () => {
      try {
        const [me, ag] = await Promise.all([api('/api/me'), api('/api/agency')]);
        setSession(me.ok ? { user: me.user, agency: ag } : null);
      } catch { setSession(null); }
    })();
  }, []);
  if (isTv) return <Tv />;
  if (window.location.pathname.replace(/\/+$/, '').endsWith('/request-access')) return <RequestAccess />;
  if (session === undefined) return null;
  if (!session) return <Login onDone={async (d) => { setToken(d.token); let user = d.user; try { const me = await api('/api/me'); if (me.ok) user = me.user; } catch {} setSession({ user, agency: d.agency }); }} />;
  const refreshMe = async () => { const me = await api('/api/me'); if (me.ok) setSession((x) => (x ? { ...x, user: me.user } : x)); };
  const refreshAgency = async () => { const ag = await api('/api/agency'); setSession((x) => (x ? { ...x, agency: ag } : x)); };
  const logout = () => { setToken(''); setSession(null); };
  return (
    <Routes>
      <Route element={<Shell user={session.user} agency={session.agency} onLogout={logout} />}>
        <Route index element={<Dashboard agency={session.agency} user={session.user} />} />
        <Route path="dispatch" element={<Dispatch user={session.user} agency={session.agency} />} />
        <Route path="safety" element={<Safety user={session.user} />} />
        <Route path="calendar" element={<Calendar user={session.user} agency={session.agency} />} />
        <Route path="fleet" element={<Fleet user={session.user} />} />
        <Route path="training" element={<Training user={session.user} agency={session.agency} />} />
        <Route path="shifts" element={<Shifts user={session.user} agency={session.agency} />} />
        <Route path="requests" element={<Requests />} />
        <Route path="menu" element={<MenuPage user={session.user} onLogout={logout} />} />
        <Route path="messages" element={<Messages />} />
        <Route path="map" element={<LiveMap />} />
        <Route path="parent/:pid?" element={session.user.parentAdminOf || session.user.isSuperAdmin ? <Parent user={session.user} /> : <Navigate to="/" replace />} />
        <Route path="platform" element={session.user.isSuperAdmin ? <Platform /> : <Navigate to="/" replace />} />
        <Route path="people" element={<People />} />
        <Route path="people/:id" element={<Profile user={session.user} onMeChanged={refreshMe} />} />
        <Route path="settings" element={<Settings user={session.user} agency={session.agency} onAgencyChanged={refreshAgency} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
