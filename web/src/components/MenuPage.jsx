import { Link } from 'react-router-dom';
import Icon from './Icons.jsx';
import { NAV_GROUPS, NAV_BOTTOM, TABS } from '../lib/nav.js';

// The phone "Menu" tab: every page in the app, in the same groups as the desktop sidebar.
export default function MenuPage({ user, onLogout }) {
  // Pages already on the bottom bar are not repeated here.
  const rest = NAV_GROUPS.flatMap((g) => g.items).filter((n) => !TABS.some((t) => t.to === n.to));
  return (
    <div className="menu-page">
      <div className="card menu-list">
        {rest.map((n) => (
          <Link key={n.to} to={n.to} className="menu-row">
            <Icon name={n.icon} /><span>{n.label}</span><i className="chev" aria-hidden="true">›</i>
          </Link>
        ))}
      </div>
      <section className="menu-g">
        <h3>Account</h3>
        <div className="card menu-list">
          {NAV_BOTTOM.filter((n) => (!n.platform || user.isSuperAdmin) && (!n.parent || user.parentAdminOf)).map((n) => (
            <Link key={n.to} to={n.to} className="menu-row"><Icon name={n.icon} /><span>{n.label}</span><i className="chev" aria-hidden="true">›</i></Link>
          ))}
          <button className="menu-row" onClick={onLogout}><Icon name="signout" /><span>Sign out</span></button>
        </div>
      </section>
    </div>
  );
}
