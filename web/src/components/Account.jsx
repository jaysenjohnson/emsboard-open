import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import About from './About.jsx';
import Avatar from './Avatar.jsx';
import { titleOf } from '../lib/perm.js';

const MODES = [['device', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];

export default function Account({ user, onLogout, theme }) {
  const [open, setOpen] = useState(false); const [about, setAbout] = useState(false); const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', away); return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const name = ((user.firstName || '') + ' ' + (user.lastName || '')).trim() || user.username;
  return (
    <div className="bell-wrap" ref={box}>
      <button className="avatar-btn" onClick={() => setOpen(!open)} aria-label="Account"><Avatar user={user} size={36} /></button>
      {open && (
        <div className="pop acct">
          <Link className="acct-head" to="/people/me" onClick={() => setOpen(false)}>
            <Avatar user={user} size={44} />
            <span><b>{name}</b><span className="muted small">{[titleOf(user), user.username].filter(Boolean).join(' · ')}</span></span>
          </Link>
          <Link className="menu-item" to="/people/me" onClick={() => setOpen(false)}>My profile</Link>
          {theme && (
            <div className="acct-theme"><span className="muted small">Appearance</span>
              <div className="seg">{MODES.map(([v, l]) => <button key={v} className={theme.mode === v ? 'on' : ''} onClick={() => theme.choose(v)}>{l}</button>)}</div>
            </div>
          )}
          <button className="menu-item" onClick={() => { setOpen(false); setAbout(true); }}>About and copyright</button>
          <div className="acct-sep" />
          <button className="menu-item out" onClick={onLogout}>Sign out</button>
        </div>
      )}
      {about && <About onClose={() => setAbout(false)} />}
    </div>
  );
}
