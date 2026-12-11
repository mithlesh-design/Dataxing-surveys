// Sidebar navigation. Only entries with a `path` are implemented; the rest are placeholders ("#").
export const NAV_ITEMS = [
  { label: 'Dashboard', icon: 'dashboard' },
  // Schedule Survey + Surveys are one module: scheduling, setup, testing and fieldwork live in each survey's workspace.
  { label: 'Surveys', icon: 'listAlt', path: '/admin/surveys' },
  { label: 'Bidding', icon: 'gavel', path: '/admin/bidding' },
  // Orders: menu entry only for now; its workflow comes later.
  { label: 'Orders', icon: 'receipt' },
  { label: 'Partners', icon: 'business' },
  { label: 'Clients', icon: 'peopleOutline' },
  { label: 'Survey Overview', icon: 'dashboard' },
  { label: 'PreScreen Questions', icon: 'verifiedUser' },
  { label: 'Change Log', icon: 'assignment' },
  { label: 'Deletion of Projects', icon: 'deleteForever' },
  { label: 'Reports Page', icon: 'assessment' },
  { label: 'Partner Client Analysis', icon: 'assessment' },
  { label: 'PreScreen Questions Edit', icon: 'edit' },
  { label: 'Access Control for All', icon: 'people' },
];
