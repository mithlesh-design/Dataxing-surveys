// Notification feed built from survey change logs (same mock store as surveyApi).
import { readDb } from './surveyApi';

const SEEN_KEY = 'dx-notifications-seen';

const readEntries = () =>
  readDb()
    .surveys.flatMap((s) => s.changeLog || [])
    .sort((a, b) => (a.at < b.at ? 1 : -1));

const seenAt = () => {
  try {
    return localStorage.getItem(SEEN_KEY) || '';
  } catch {
    return '';
  }
};

const later = (fn) => new Promise((resolve) => setTimeout(() => resolve(fn()), 250));

export const activityApi = {
  recent: (limit = 8) => later(() => readEntries().slice(0, limit)),
  unreadCount: () =>
    later(() => {
      const since = seenAt();
      return readEntries().filter((e) => !since || e.at > since).length;
    }),
  markSeen: () => {
    try {
      localStorage.setItem(SEEN_KEY, new Date().toISOString());
    } catch {
      // ignore
    }
  },
};
