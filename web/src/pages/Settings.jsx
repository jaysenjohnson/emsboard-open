import { useState } from 'react';
import { can } from '../lib/perm.js';
import People from './settings/People.jsx';
import { Coverage, Features, HolidayThemes, AgencyTheme } from './settings/Agency.jsx';
import { Password } from './settings/Password.jsx';
import { Security } from './settings/Security.jsx';
import FleetChecklist from './settings/FleetChecklist.jsx';
import TrainingSettings from './settings/Training.jsx';
import { AgencyProfile } from './settings/AgencyProfile.jsx';
import { Weather, Roads, RefreshNow, ManualPasses, MapSettings } from './settings/Feeds.jsx';
import { Email, TvDisplays, MyNotifications } from './settings/System.jsx';

export default function Settings({ user, agency, onAgencyChanged }) {
  const role = String(user.role || '').toLowerCase();
  const canAgency = can(user, 'agency.manage');
  const tabs = [
    { id: 'me', group: 'Account', label: 'My notifications', show: true, el: <MyNotifications /> },
    { id: 'password', group: 'Account', label: 'Password', show: true, el: <Password /> },
    { id: 'security', group: 'Account', label: 'Sign-in security', show: true, el: <Security user={user} /> },
    { id: 'people', group: 'Agency', label: 'People', show: can(user, 'users.manage'), el: <People user={user} /> },
    { id: 'agency', group: 'Agency', label: 'Agency profile', show: canAgency, el: <AgencyProfile agencyId={user.agencyId || agency?.id} onSaved={onAgencyChanged} /> },
    { id: 'coverage', group: 'Agency', label: 'Coverage', show: can(user, 'coverage.manage'), el: <Coverage canEdit={can(user, 'coverage.manage')} /> },
    { id: 'features', group: 'Agency', label: 'Features', show: can(user, 'features.manage'), el: <><Features canEdit /><AgencyTheme canEdit /></> },
    { id: 'holidays', group: 'Agency', label: 'Holiday themes', show: can(user, 'holidays.manage'), el: <HolidayThemes canEdit={can(user, 'holidays.manage')} /> },
    { id: 'fleetcheck', group: 'Agency', label: 'Fleet checklist', show: can(user, 'dispatch.manage'), el: <FleetChecklist /> },
    { id: 'training', group: 'Agency', label: 'Training', show: can(user, 'training.manage'), el: <TrainingSettings canEdit /> },
    { id: 'weather', group: 'Feeds and map', label: 'Weather', show: can(user, 'dispatch.manage'), el: <><Weather /><RefreshNow /></> },
    { id: 'roads', group: 'Feeds and map', label: 'Roads', show: can(user, 'dispatch.manage'), el: <><Roads /><ManualPasses /></> },
    { id: 'map', group: 'Feeds and map', label: 'Live map', show: can(user, 'dispatch.manage'), el: <MapSettings /> },
    { id: 'tv', group: 'System', label: 'TV displays', show: canAgency, el: <TvDisplays agency={agency} /> },
    { id: 'email', group: 'System', label: 'Email (SMTP)', show: role === 'admin', el: <Email /> }
  ].filter((t) => t.show);
  const [tab, setTab] = useState(tabs[0].id);
  const cur = tabs.find((t) => t.id === tab) || tabs[0];
  return (
    <>
      <div className="page-head"><h1 className="page-title" style={{ margin: 0 }}>Settings</h1></div>
      <div className="set-wrap">
        <div className="set-nav">
          {[...new Set(tabs.map((t) => t.group))].map((g) => (
            <div key={g} className="set-g">
              <div className="nav-h">{g}</div>
              {tabs.filter((t) => t.group === g).map((t) => <button key={t.id} className={'set-link' + (t.id === cur.id ? ' on' : '')} onClick={() => setTab(t.id)}>{t.label}</button>)}
            </div>
          ))}
        </div>
        <div className="set-body" key={cur.id}>{cur.el}</div>
      </div>
    </>
  );
}
