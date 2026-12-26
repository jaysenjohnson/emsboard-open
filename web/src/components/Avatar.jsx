// Round profile photo, or the person's initials on their colour when they have no photo.
export default function Avatar({ user, size = 36, className = '', style }) {
  const u = user || {};
  const name = u.name || ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.username || u.user || '?';
  const parts = name.split(/\s+/).filter(Boolean);
  const initials = ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  const box = { width: size, height: size, borderRadius: '50%', flex: '0 0 auto', overflow: 'hidden', display: 'grid', placeItems: 'center', fontWeight: 800, color: '#fff', fontSize: Math.max(11, size * 0.38), background: u.avatar_color || '#0084FF', ...style };
  return <span className={className} style={box}>{u.avatar_url ? <img src={u.avatar_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}</span>;
}
