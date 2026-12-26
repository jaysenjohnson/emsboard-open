// Which holiday theme (if any) the TV should show today. Mirrors the classic TV page.
// `themes` is the agency's setting from /api/holiday-themes: { enabled, christmas, thanksgiving, ... }.
function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
const memorialMonday = (y) => { const d = new Date(y, 4, 31); while (d.getDay() !== 1) d.setDate(d.getDate() - 1); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

export const PARTICLES = {
  christmas: { kind: 'snow', wire: '#1a4d2e', bulbs: ['#ff2d2d', '#22c55e', '#ffd93d', '#38bdf8', '#ff7ed6', '#ff9f1c'] },
  thanksgiving: { kind: 'leaves', wire: '#6b3f1d', bulbs: ['#ff7a1a', '#ffc21a', '#c2410c', '#7c2d12', '#f59e0b', '#a16207'] },
  halloween: { kind: 'spooky', wire: '#1a1a1a', bulbs: ['#ff7518', '#a855f7', '#22c55e', '#ff9f1c', '#7c3aed', '#facc15'] }
};
export const ACCENTS = { valentines: '#ff4d6d', easter: '#b5e48c', memorial: '#b22234', independence: '#3c3b6e' };

export function activeHoliday(themes, now = new Date()) {
  const t = themes || {}; if (t.enabled === false) return null;
  const on = (k) => t[k] !== false;
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const today = new Date(y, m, d);
  if (on('christmas') && (m === 11 || (m === 0 && d <= 2))) return 'christmas';
  const nov1 = new Date(y, 10, 1), tg = new Date(y, 10, 1 + ((4 - nov1.getDay() + 7) % 7) + 21);
  if (on('thanksgiving') && now >= addDays(tg, -7) && now <= addDays(tg, 2)) return 'thanksgiving';
  if (on('halloween') && ((m === 9 && d >= 20) || (m === 10 && d <= 1))) return 'halloween';
  if (on('valentines') && m === 1 && d >= 10 && d <= 15) return 'valentines';
  const easter = easterSunday(y);
  if (on('easter') && today >= addDays(easter, -2) && today <= addDays(easter, 1)) return 'easter';
  const mem = memorialMonday(y);
  if (on('memorial') && today >= addDays(mem, -3) && today <= mem) return 'memorial';
  if (on('independence') && m === 6 && d >= 1 && d <= 5) return 'independence';
  return null;
}
