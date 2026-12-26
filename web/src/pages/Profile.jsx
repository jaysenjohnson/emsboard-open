import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import { shrinkImage } from '../lib/image.js';
import { can, roleLabel, titleOf } from '../lib/perm.js';

const VIS = [['agency', '🌐', 'Everyone in my agency'], ['supervisors', '👥', 'Supervisors and admins'], ['admins', '🔒', 'Admins only']];
const WALL = [['agency', '🌐', 'Everyone can post'], ['none', '🔒', 'Only me']];
const when = (ms) => new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Wall({ profile, me, admin, owner, preview, priv, onPriv }) {
  const [posts, setPosts] = useState(null); const [text, setText] = useState(''); const [err, setErr] = useState('');
  const load = useCallback(async () => { const r = await api('/api/profile/' + profile.id + '/posts'); setPosts(r.ok ? r.posts : []); }, [profile.id]);
  useEffect(() => { load(); }, [load]);
  const wallOff = (profile.privacy || {}).wall === 'none' && !owner;
  async function post() { if (!text.trim()) return; const r = await api('/api/profile/' + profile.id + '/posts', { method: 'POST', body: { text } }); if (r.ok) { setText(''); setErr(''); load(); } else setErr(r.msg || 'Could not post'); }
  async function like(p) { const r = await api('/api/profile/posts/' + p.id + '/like', { method: 'POST' }); if (r.ok) setPosts(posts.map((x) => (x.id === p.id ? { ...x, likes: r.likes } : x))); }
  async function del(p) { if (!window.confirm('Delete this post?')) return; const r = await api('/api/profile/posts/' + p.id, { method: 'DELETE' }); if (r.ok) load(); else setErr(r.msg || 'Could not delete'); }
  return (
    <section className="card">
      <div className="wall-h"><h2>Wall</h2>{owner && <AudiencePick value={priv.wall === 'none' ? 'none' : 'agency'} options={WALL} onChange={(v) => onPriv({ ...priv, wall: v })} label="Who can post on my wall" />}</div>
      {wallOff ? <div className="muted">This person has turned off wall posts.</div> : preview ? <div className="muted">Posting is switched off while you preview.</div> : (
        <div className="wall-new"><textarea className="f area" rows={2} maxLength={2000} placeholder={owner ? 'Share something with your crew' : 'Write on ' + (profile.firstName || 'their') + "'s wall"} value={text} onChange={(e) => setText(e.target.value)} /><button className="btn sm" onClick={post} disabled={!text.trim()}>Post</button></div>
      )}
      {err && <div className="err">{err}</div>}
      {!posts ? <div className="muted">Loading…</div> : posts.length === 0 ? <div className="muted" style={{ marginTop: 8 }}>No posts yet.</div> : posts.map((p) => (
        <div className="wall-post" key={p.id}>
          <Avatar user={{ name: p.authorName, avatar_url: p.authorAvatar }} size={34} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div><Link to={'/people/' + p.authorId}><b>{p.authorName}</b></Link> <span className="muted small">{when(p.createdAt)}</span></div>
            <div className="wall-text">{p.text}</div>
            <div className="wall-act">
              <button className={'linklike' + ((p.likes || []).includes(me.id) ? ' on' : '')} onClick={() => like(p)} disabled={!!preview}>{(p.likes || []).includes(me.id) ? '♥ Liked' : '♡ Like'}{(p.likes || []).length ? ' · ' + p.likes.length : ''}</button>
              {!preview && (p.authorId === me.id || owner || admin) && <button className="linklike" onClick={() => del(p)}>Delete</button>}
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

// Facebook-style audience button: a small pill next to a field that opens a short list of who can see it.
function AudiencePick({ value, options, onChange, label, icon = true, placeholder = false }) {
  const [open, setOpen] = useState(false); const box = useRef(null);
  useEffect(() => { if (!open) return; const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false); document.addEventListener('mousedown', away); return () => document.removeEventListener('mousedown', away); }, [open]);
  const cur = options.find((o) => o[0] === value) || options[0];
  return (
    <span className="aud" ref={box}>
      <button type="button" className="aud-btn" onClick={() => setOpen(!open)} title={label} aria-label={placeholder ? label : label + ': ' + cur[2]}>{placeholder ? '👁 ' + label + ' ▾' : <>{icon && <span>{cur[1]}</span>} {cur[2]} ▾</>}</button>
      {open && <div className="aud-pop">{options.map((o) => <button type="button" key={o[0]} className={!placeholder && o[0] === cur[0] ? 'on' : ''} onClick={() => { setOpen(false); onChange(o[0]); }}><span className="aud-i">{o[1]}</span><span>{o[2]}</span>{!placeholder && o[0] === cur[0] && <span className="aud-ck">✓</span>}</button>)}</div>}
    </span>
  );
}

function ContactEdit({ p, reload, priv, onPriv }) {
  const [f, setF] = useState({ phone: p.phone || '', email: p.email || '', home_base: p.home_base || '' }); const [msg, setMsg] = useState(''); const [pending, setPending] = useState(null); const [code, setCode] = useState('');
  const loadPending = useCallback(async () => { const r = await api('/api/profile/me'); if (r.ok) setPending(r.pending_email || null); }, []);
  useEffect(() => { loadPending(); }, [loadPending]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const dirty = f.phone !== (p.phone || '') || f.email !== (p.email || '') || f.home_base !== (p.home_base || '');
  async function save() { const r = await api('/api/profile/me', { method: 'PATCH', body: f }); setMsg(r.ok ? (r.msg || 'Saved') : r.msg || 'Could not save'); reload(); loadPending(); }
  async function verify() { const r = await api('/api/profile/verify-email', { method: 'POST', body: { code } }); setMsg(r.ok ? 'Email verified' : r.msg || 'Wrong code'); if (r.ok) setCode(''); reload(); loadPending(); }
  async function resend() { const r = await api('/api/profile/resend-email-verification', { method: 'POST' }); setMsg(r.ok ? 'Code sent again' : r.msg || 'Could not resend'); }
  return (
    <section className="card"><h2>Contact details</h2>
      <div className="form-grid">
        <label><span className="lab-row">Phone <AudiencePick value={priv.phone} options={VIS} onChange={(v) => onPriv({ ...priv, phone: v })} label="Who can see my phone" /></span><input className="f" type="tel" value={f.phone} onChange={set('phone')} /></label>
        <label><span className="lab-row">Email <AudiencePick value={priv.email} options={VIS} onChange={(v) => onPriv({ ...priv, email: v })} label="Who can see my email" /></span><input className="f" type="email" value={f.email} onChange={set('email')} /></label>
        <label>Home base<input className="f" value={f.home_base} onChange={set('home_base')} /></label>
      </div>
      {pending && <div className="note" style={{ marginTop: 10 }}>We sent a 6-digit code to {pending}. Enter it to confirm the new email.<div style={{ display: 'flex', gap: 8, marginTop: 6, alignItems: 'center' }}><input className="f" style={{ maxWidth: 140 }} placeholder="Code" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} /><button className="ghost" onClick={verify} disabled={!code.trim()}>Verify</button><button className="linklike" onClick={resend}>Send again</button></div></div>}
      <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center' }}><button className="ghost" onClick={save} disabled={!dirty}>Save</button><span className="muted">{msg}</span></div>
    </section>
  );
}

function PicMenu({ has, label, className, onChoose, onRemove, children }) {
  const [open, setOpen] = useState(false); const box = useRef(null);
  useEffect(() => { if (!open) return; const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false); document.addEventListener('mousedown', away); return () => document.removeEventListener('mousedown', away); }, [open]);
  return (
    <span className={'picmenu ' + className} ref={box}>
      <button className={className + '-btn'} onClick={() => setOpen(!open)} aria-label={label} title={label}>{children}</button>
      {open && <div className="pic-pop"><button onClick={() => { setOpen(false); onChoose(); }}>{has ? 'Choose a new one' : 'Choose a picture'}</button>{has && <button className="danger" onClick={() => { setOpen(false); onRemove(); }}>Remove</button>}</div>}
    </span>
  );
}

const AUDIENCE = [['member', '👤', 'A coworker'], ['supervisor', '👥', 'A supervisor'], ['agency_admin', '🛡', 'An admin']];

export default function Profile({ user: me, onMeChanged }) {
  const { id } = useParams(); const nav = useNavigate();
  const uid = id === 'me' ? me.id : Number(id);
  const [p, setP] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [bio, setBio] = useState(''); const [priv, setPriv] = useState({});
  const self = uid === me.id; const [preview, setPreview] = useState(''); // preview: see your own profile the way a coworker, supervisor or admin sees it
  const owner = self && !preview; const admin = can(me, 'users.manage') && !preview;
  const photoRef = useRef(null); const coverRef = useRef(null);
  const load = useCallback(async () => {
    const r = await api(self ? '/api/profile/me' : '/api/users/' + uid);
    if (r.ok) { setP(r.user); setBio(r.user.bio || ''); setPriv({ phone: 'agency', email: 'agency', wall: 'agency', ...(r.user.privacy || {}) }); setErr(''); } else setErr(r.msg || 'Person not found');
  }, [uid, self]);
  useEffect(() => { setP(null); load(); }, [load]);
  if (err) return <div className="card"><div className="err">{err}</div><Link to="/people">Back to people</Link></div>;
  if (!p) return <div className="muted">Loading…</div>;
  const canEditPics = owner || admin;
  const base = self ? '/api/profile' : '/api/admin/users/' + uid;
  async function upload(kind, file) {
    try {
      const image = await shrinkImage(file, kind === 'avatar' ? 600 : 1800);
      const r = await api(base + '/' + kind, { method: 'POST', body: { image } });
      setMsg(r.ok ? (kind === 'avatar' ? 'Photo updated' : 'Cover updated') : r.msg || 'Upload failed');
      if (r.ok) { load(); if (owner && onMeChanged) onMeChanged(); }
    } catch (e) { setMsg(e.message); }
  }
  async function remove(kind) { const r = await api(base + '/' + kind, { method: 'DELETE' }); setMsg(r.ok ? 'Removed' : r.msg || 'Failed'); if (r.ok) { load(); if (owner && onMeChanged) onMeChanged(); } }
  async function saveBio() { const r = await api('/api/profile/me', { method: 'PATCH', body: { bio } }); setMsg(r.ok ? 'Saved' : r.msg || 'Failed'); if (r.ok) load(); }
  async function savePriv(next) { setPriv(next); const r = await api('/api/profile/me', { method: 'PATCH', body: { privacy: next } }); setMsg(r.ok ? 'Privacy saved' : r.msg || 'Failed'); }
  const name = ((p.firstName || '') + ' ' + (p.lastName || '')).trim() || p.username;
  const pick = (ref, kind) => <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(kind, f); }} />;
  const chips = [titleOf(p), p.role !== p.position && p.role !== 'member' && !titleOf(p).split(' · ').includes(roleLabel(p.role)) ? roleLabel(p.role) : '', p.shift ? 'Shift ' + p.shift : '', p.home_base].filter(Boolean);
  const sees = (lvl) => !preview || lvl === 'agency' || (lvl === 'supervisors' && ['supervisor', 'agency_admin', 'admin'].includes(preview)) || (lvl === 'admins' && ['agency_admin', 'admin'].includes(preview));
  const shown = { phone: sees(priv.phone) ? p.phone : '', email: sees(priv.email) ? p.email : '' };
  return (
    <div className="profile">
      {preview && <div className="va-bar p-preview" role="status"><span>Previewing your profile as <select value={preview} onChange={(e) => setPreview(e.target.value)}>{AUDIENCE.map(([v, , l]) => <option key={v} value={v}>{l.toLowerCase()}</option>)}</select> would see it</span><button onClick={() => setPreview('')}>Exit preview</button></div>}
      <button className="linklike back" onClick={() => nav(-1)}>← Back</button>
      <section className="card p-top">
        <div className={'p-cover' + (p.cover_url ? ' has' : '')} style={p.cover_url ? { '--cover': 'url("' + p.cover_url + '")' } : null}>
          {canEditPics && <PicMenu className="cv" has={!!p.cover_url} label="Cover photo" onChoose={() => coverRef.current.click()} onRemove={() => remove('cover')}>{p.cover_url ? 'Edit cover' : 'Add cover'}</PicMenu>}
        </div>
        <div className="p-head">
          <div className="av-wrap">
            <Avatar className="av" user={p} size={128} />
            {canEditPics && <PicMenu className="av-cam-wrap" has={!!p.avatar_url} label="Profile photo" onChoose={() => photoRef.current.click()} onRemove={() => remove('avatar')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>
            </PicMenu>}
          </div>
          <div className="p-id">
            <h1>{name}</h1>
            {chips.length > 0 && <div className="p-sub">{chips.join('  ·  ')}</div>}
            <div className="p-meta">
              {shown.phone && <a href={'tel:' + shown.phone}>{shown.phone}</a>}
              {shown.email && <a href={'mailto:' + shown.email}>{shown.email}</a>}
              {!shown.phone && !shown.email && <span className="muted">Contact details not shared</span>}
            </div>
          </div>
          <div className="p-actions">
            {self && !preview && <AudiencePick value="" options={AUDIENCE} onChange={(v) => { window.scrollTo(0, 0); setPreview(v); }} label="View as" icon={false} placeholder />}
            {!self && <Link className="btn sm p-msg" to="/messages" state={{ to: p.username }}>Message</Link>}
          </div>
        </div>
        {msg && <div className="p-note">{msg}</div>}
        {pick(photoRef, 'avatar')}{pick(coverRef, 'cover')}
      </section>
      <div className="p-grid single">
        <div>
          {(owner || p.bio) && (
            <section className="card"><h2>About</h2>
              {owner ? (<><textarea className="f area" rows={3} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Tell your crew a bit about yourself" /><div style={{ marginTop: 10 }}><button className="ghost" onClick={saveBio} disabled={bio === (p.bio || '')}>Save</button></div></>)
                : <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{p.bio}</div>}
            </section>
          )}
          {owner && <ContactEdit p={p} reload={load} priv={priv} onPriv={savePriv} />}
          <Wall profile={p} me={me} admin={admin} owner={owner} preview={!!preview} priv={priv} onPriv={savePriv} />
        </div>
      </div>
    </div>
  );
}
