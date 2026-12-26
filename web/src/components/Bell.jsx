import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import Icon from './Icons.jsx';

const ago = (iso) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'now'; if (m < 60) return m + 'm'; if (m < 1440) return Math.floor(m / 60) + 'h'; return Math.floor(m / 1440) + 'd';
};

export default function Bell() {
  const [list, setList] = useState([]); const [unread, setUnread] = useState(0); const [open, setOpen] = useState(false); const box = useRef(null);
  const load = useCallback(async () => { try { const r = await api('/api/notifications'); if (r.ok) { setList(r.notifications || []); setUnread(r.unread || 0); } } catch {} }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', away); return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const nav = useNavigate();
  const act = async (path, method = 'POST', body) => { await api(path, { method, body }); load(); };
  return (
    <div className="bell-wrap" ref={box}>
      <button className="hbtn icon" onClick={() => { setOpen(!open); if (!open) load(); }} aria-label="Notifications" title="Notifications"><Icon name="bell" />{unread > 0 && <span className="badge">{unread > 99 ? '99+' : unread}</span>}</button>
      {open && (
        <div className="pop">
          <div className="pop-h"><b>Notifications</b><div className="grow" />{unread > 0 && <button className="linklike" onClick={() => act('/api/notifications/read-all')}>Mark all read</button>}{list.length > 0 && <button className="linklike" onClick={() => act('/api/notifications/clear')}>Clear</button>}</div>
          <div className="pop-b">
            {list.length ? list.map((n) => (
              <div key={n.id} className={'nitem' + (n.read ? '' : ' unread')} onClick={() => { if (!n.read) act('/api/notifications/read', 'POST', { id: n.id }); if (n.type === 'timeoff_request') { setOpen(false); nav('/requests'); } }}>
                <div className="nt"><b>{n.title}</b><span className="muted">{ago(n.createdAt)}</span></div>
                {n.body ? <div className="muted">{n.body}</div> : null}
                <button className="x" onClick={(e) => { e.stopPropagation(); act('/api/notifications/' + n.id, 'DELETE'); }} aria-label="Dismiss">✕</button>
              </div>
            )) : <div className="empty">You're all caught up</div>}
          </div>
        </div>
      )}
    </div>
  );
}
