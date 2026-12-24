// Who else has a bid or an order open right now, for the conflict alerts. Every open bid / order page announces
// itself (user, what they are doing) every few seconds; entries that stop being renewed expire. In the demo this
// goes through localStorage, so it works between browser tabs (open the same bid as two users in two tabs); with a
// backend, send the same heartbeat to the server (or a websocket) and read the others from there.
import { useEffect, useRef, useState } from 'react';
import { uuid } from '../utils/ids';

const KEY = 'dx-presence';
const BEAT_MS = 4000;
const TTL_MS = 12000;

// One id per page load: a duplicated tab (which copies sessionStorage) still counts as someone else.
const sessionId = uuid();

const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch {
    return {};
  }
};

const write = (entries) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    // storage unavailable: no alerts, everything else works
  }
};

const fresh = (entries, now) => Object.fromEntries(Object.entries(entries).filter(([, e]) => now - e.at < TTL_MS));

const announce = (entry) => {
  const now = Date.now();
  const entries = fresh(read(), now);
  if (entry) entries[sessionId] = { ...entry, at: now };
  else delete entries[sessionId];
  write(entries);
};

/**
 * Announces that `user` has `resource` (e.g. "bid:<id>", "order:<id>") open, doing `activity` ('viewing',
 * 'editing the specs'...), and returns the others who have it open: [{ session, name, activity, since, sameUser }].
 * `editing` marks activities that change data, so the alert can say when both sides are editing.
 */
export default function usePresence(resource, user, activity = 'viewing', editing = false) {
  const [others, setOthers] = useState([]);
  const since = useRef(Date.now());
  const latest = useRef({ activity, editing });
  latest.current = { activity, editing };

  useEffect(() => {
    if (!resource || !user) return undefined;
    since.current = Date.now();
    const beat = () => {
      announce({ resource, name: user, activity: latest.current.activity, editing: latest.current.editing, since: since.current });
      refresh();
    };
    const refresh = () => {
      const now = Date.now();
      const list = Object.entries(fresh(read(), now))
        .filter(([id, e]) => id !== sessionId && e.resource === resource)
        .map(([id, e]) => ({ session: id, name: e.name, activity: e.activity, editing: Boolean(e.editing), since: e.since, sameUser: e.name === user }))
        .sort((a, b) => a.since - b.since);
      setOthers((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
    };
    beat();
    const timer = setInterval(beat, BEAT_MS);
    const onStorage = (e) => {
      if (e.key === KEY) refresh();
    };
    const leave = () => announce(null);
    window.addEventListener('storage', onStorage);
    window.addEventListener('beforeunload', leave);
    return () => {
      clearInterval(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('beforeunload', leave);
      leave();
    };
  }, [resource, user]);

  // A change of activity is announced right away, not at the next beat.
  useEffect(() => {
    if (!resource || !user) return;
    announce({ resource, name: user, activity, editing, since: since.current });
  }, [resource, user, activity, editing]);

  return others;
}
