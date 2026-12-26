export const NAV_GROUPS = [
  { label: 'Operations', items: [
    { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
    { to: '/dispatch', label: 'Dispatch', icon: 'dispatch' },
    { to: '/map', label: 'Live map', icon: 'map' },
    { to: '/fleet', label: 'Fleet', icon: 'fleet' }
  ] },
  { label: 'Schedule', items: [
    { to: '/shifts', label: 'Shifts & Crew', icon: 'shifts' },
    { to: '/requests', label: 'Requests', icon: 'swap', badge: true },
    { to: '/calendar', label: 'Calendar', icon: 'calendar' }
  ] },
  { label: 'Team', items: [
    { to: '/people', label: 'People', icon: 'people' },
    { to: '/training', label: 'Training', icon: 'training' },
    { to: '/safety', label: 'Safety', icon: 'safety' }
  ] }
];
export const NAV_BOTTOM = [
  { to: '/parent', label: 'Company', icon: 'dashboard', parent: true },
  { to: '/platform', label: 'Platform', icon: 'settings', platform: true },
  { to: '/settings', label: 'Settings', icon: 'settings' }
];


// Bottom tab bar on phones. Everything else is one tap away under Menu.
export const TABS = [
  { to: '/', label: 'Home', icon: 'dashboard', end: true },
  { to: '/dispatch', label: 'Dispatch', icon: 'dispatch' },
  { to: '/shifts', label: 'Shifts', icon: 'shifts' },
  { to: '/requests', label: 'Requests', icon: 'swap', badge: true }
];
