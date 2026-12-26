// The server sends each person's capability list (user.caps) and is the only place roles are defined.
export function can(user, perm) {
  return !!user && Array.isArray(user.caps) && user.caps.includes(perm);
}
export const ROLES = [
  ['member', 'Member', 'See the schedule, crews, calendar and people. Request shifts and time off. Use their own profile.'],
  ['dispatcher', 'Dispatcher', 'Everything a Member can do, plus dispatch, unit status, crew assignments and calendar events.'],
  ['supervisor', 'Supervisor', 'Everything a Dispatcher can do, plus people, training sign-off, Coverage and Holiday themes.'],
  ['agency_admin', 'Agency Admin', 'Full control of their own agency, including Features, TV displays and agency settings.'],
  ['admin', 'Site Admin', 'Full control of every agency and the whole site.']
];
export const roleLabel = (r) => (ROLES.find((x) => x[0] === r) || [0, r || ''])[1];
export const POSITIONS = ['Driver', 'EMT', 'AEMT', 'Paramedic', 'Operations Manager', 'General Manager', 'Ride-Along', 'Other'];
// A person's title line: their position, Supervisor when that is their role, then the FTO and Trainee tick boxes.
export const titleOf = (u) => [u && u.position, u && u.role === 'supervisor' && 'Supervisor', u && u.isFto && 'FTO', u && u.isTrainee && 'Trainee'].filter(Boolean).join(' · ');
