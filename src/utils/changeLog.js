import { formatLogStamp } from './format';

export const ACTION_BADGE = {
  create: 'badge-success',
  update: 'badge-info',
  status_change: 'badge-warning',
  delete: 'badge-danger',
  partner_add: 'badge-primary',
  partner_update: 'badge-info',
  partner_remove: 'badge-danger',
};

export const summarizeLog = (entry) => {
  const stamp = formatLogStamp(entry.at);
  switch (entry.action) {
    case 'create':
      return `${entry.target} created by ${entry.who} (${stamp})`;
    case 'delete':
      return `${entry.target} was removed by ${entry.who} (${stamp})`;
    case 'partner_add':
      return `${entry.target} was updated by ${entry.who} : added partner ${entry.changes?.[0]?.to} (${stamp})`;
    case 'partner_remove':
      return `${entry.target} was updated by ${entry.who} : removed partner ${entry.changes?.[0]?.from} (${stamp})`;
    default: {
      const parts = (entry.changes || []).map((c) => `changed ${c.field} from "${c.from}" to "${c.to}"`);
      return `${entry.target} was updated by ${entry.who} : ${parts.join(', ')} (${stamp})`;
    }
  }
};

// Entries about one child project: tagged with its market code, or targeting `<project>_<code>` (optionally with a suffix or " / item").
export const isChildLogEntry = (survey, child, entry) => {
  if (entry.code) return entry.code === child.code;
  const name = `${survey.projectName}_${child.code}`;
  return entry.target === name || entry.target.startsWith(`${name}_`) || entry.target.startsWith(`${name} / `);
};
