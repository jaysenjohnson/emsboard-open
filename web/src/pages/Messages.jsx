import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';

const when = (iso) => { const d = new Date(iso); const t = new Date(); return d.toDateString() === t.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };

export default function Messages() {
  const loc = useLocation();
  const [convs, setConvs] = useState([]); const [people, setPeople] = useState([]); const [peer, setPeer] = useState(null); const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState(''); const [err, setErr] = useState(''); const [q, setQ] = useState(''); const [all, setAll] = useState(false); const end = useRef(null);
  const loadConvs = useCallback(async () => { try { const r = await api('/api/messages/conversations'); if (r.ok) setConvs(r.conversations || []); } catch {} }, []);
  const loadThread = useCallback(async (u) => { if (!u) return; try { const r = await api('/api/messages/' + encodeURIComponent(u)); if (r.ok) { setMsgs(r.messages || []); loadConvs(); } } catch {} }, [loadConvs]);
  useEffect(() => { loadConvs(); api('/api/messages/users').then((r) => r.ok && setPeople(r.users || [])); }, [loadConvs]);
  useEffect(() => { const want = loc.state && loc.state.to; if (want && people.length) { const p = people.find((x) => x.user === want); if (p) setPeer(p); } }, [loc.state, people]);
  useEffect(() => { if (!peer) return; loadThread(peer.user); const t = setInterval(() => loadThread(peer.user), 8000); return () => clearInterval(t); }, [peer, loadThread]);
  useEffect(() => { const t = setInterval(loadConvs, 15000); return () => clearInterval(t); }, [loadConvs]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs]);
  async function send() {
    if (!text.trim() || !peer) return;
    const r = await api('/api/messages', { method: 'POST', body: { to: peer.user, text } });
    if (r.ok) { setText(''); setErr(''); loadThread(peer.user); } else setErr(r.msg || 'Could not send');
  }
  const first = (p) => (p.name || p.user || '').trim().split(/\s+/)[0].toLowerCase();
  const needle = q.trim().toLowerCase();
  // Typing matches the START of a first name (or of the full name), never letters in the middle. Results run A to Z by first name.
  const matches = people.filter((p) => !needle || first(p).startsWith(needle) || (p.name || '').toLowerCase().startsWith(needle))
    .sort((a, b) => first(a).localeCompare(first(b)) || (a.name || '').localeCompare(b.name || ''));
  const open = (p) => { setPeer(p); setQ(''); setAll(false); setMsgs([]); };
  return (
    <>
      <div className="page-head"><h1 className="page-title" style={{ margin: 0 }}>Messages</h1></div>
      <div className={'msgs' + (peer ? ' has-peer' : '')}>
        <section className="card conv-list">
          <div className="conv-search">
            <input className="f" placeholder="Search by first name" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className={'ghost' + (all || q.trim() ? ' on' : '')} onClick={() => { setAll(!all); setQ(''); }}>{all || q.trim() ? 'Chats' : 'All people'}</button>
          </div>
          {(q.trim() || all) ? (matches.length ? matches.map((p) => <button key={p.id} className="conv person" onClick={() => open(p)}><Avatar user={p} size={30} /><span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}><b>{p.name}</b><br /><span className="muted">{p.position || p.role}</span></span></button>) : <div className="empty">No one matches "{q}"</div>) : (
            convs.length ? convs.map((c) => (
              <button key={c.user} className={'conv' + (peer?.user === c.user ? ' on' : '')} onClick={() => open(c)}>
                <div className="nt"><b>{c.name}</b>{c.unread > 0 && <span className="badge in">{c.unread}</span>}</div>
                <span className="muted ell">{c.lastMessage.deleted ? 'Message removed' : c.lastMessage.text}</span>
              </button>
            )) : <div className="empty">No conversations yet. Search for someone above to start one.</div>
          )}
        </section>
        <section className="card thread">
          {!peer ? <div className="empty">Pick a conversation</div> : (
            <>
              <div className="thread-h"><button className="ghost back" onClick={() => setPeer(null)}>←</button><b>{peer.name}</b></div>
              <div className="thread-b">
                {msgs.map((m) => <div key={m.id} className={'bub ' + (m.from === peer.user ? 'them' : 'me')}>{m.deleted ? <i className="muted">Message removed</i> : m.text}<small>{when(m.createdAt)}</small></div>)}
                <div ref={end} />
              </div>
              {err && <div className="err">{err}</div>}
              <div className="thread-f"><input className="f" placeholder="Write a message" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} /><button className="btn sm" onClick={send}>Send</button></div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
