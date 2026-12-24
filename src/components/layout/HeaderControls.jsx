import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../Icons';
import { HEADER_COUNTRIES } from '../../data/constants';
import { useApp } from '../../context/AppContext';
import { USERS, followsBid } from '../../data/users';
import { activityApi } from '../../api/activityApi';
import { biddingApi, subscribeToData, subscribeToNotifications, subscribeToReplies } from '../../bidding/api/biddingApi';
import { bidPath } from '../../bidding/paths';
import { orderPath } from '../../orders/paths';
import { formatLogWhen } from '../../utils/format';
import { summarizeLog } from '../../utils/changeLog';

export function CountrySelect({ className = '' }) {
  const { headerCountry, setHeaderCountry } = useApp();
  return (
    <select
      className={`dx-header-select dx-country-select text-center ${className}`}
      value={headerCountry}
      onChange={(e) => setHeaderCountry(e.target.value)}
      aria-label="Market"
    >
      <option value="">All Countries</option>
      {HEADER_COUNTRIES.map((c) => (
        <option key={c.code} value={c.code}>
          {c.label}
        </option>
      ))}
    </select>
  );
}

export function LanguageSelect({ className = '' }) {
  const { language, setLanguage } = useApp();
  return (
    <select
      className={`dx-header-select ${className}`}
      value={language}
      onChange={(e) => setLanguage(e.target.value)}
      aria-label="Language"
    >
      <option value="en">English</option>
      <option value="hi">{'हिन्दी'}</option>
    </select>
  );
}

const useOutsideClose = (open, setOpen) => {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);
  return ref;
};

export function NotificationsMenu({ withLabel = false }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ loading: false, items: [], unread: 0, error: '' });
  const [replies, setReplies] = useState([]);
  const ref = useOutsideClose(open, setOpen);
  const { currentUser } = useApp();

  // Client replies on bids the user has not opened yet. They stay listed until the thread is opened.
  const loadReplies = useCallback(
    () =>
      biddingApi
        .unreadReplies(currentUser.name)
        .then((list) => setReplies(list.filter((r) => followsBid(currentUser, r))))
        .catch(() => {}),
    [currentUser],
  );
  useEffect(() => {
    loadReplies();
    return subscribeToReplies(loadReplies);
  }, [loadReplies]);

  // Bidding and order notifications for this user: spec changes, N revisions to approve, closures, notes...
  const [alerts, setAlerts] = useState([]);
  const loadAlerts = useCallback(
    () =>
      biddingApi
        .notifications(currentUser.name)
        .then(setAlerts)
        .catch(() => {}),
    [currentUser.name],
  );
  useEffect(() => {
    loadAlerts();
    const offNotes = subscribeToNotifications(loadAlerts);
    const offData = subscribeToData(loadAlerts);
    return () => {
      offNotes();
      offData();
    };
  }, [loadAlerts]);
  const readAlert = (ids) => biddingApi.markNotificationsRead(ids, currentUser.name).then(loadAlerts).catch(() => {});
  const unread = state.unread + replies.length + alerts.length;

  const refreshCount = () =>
    activityApi
      .unreadCount()
      .then((unread) => setState((s) => ({ ...s, unread })))
      .catch(() => {});

  useEffect(() => {
    refreshCount();
    const t = setInterval(refreshCount, 15000);
    return () => clearInterval(t);
  }, []);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      loadReplies();
      setState((s) => ({ ...s, loading: true, error: '' }));
      activityApi
        .recent(8)
        .then((items) => {
          setState({ loading: false, items, unread: 0, error: '' });
          activityApi.markSeen();
        })
        .catch((err) => setState((s) => ({ ...s, loading: false, error: err.message })));
    }
  };

  return (
    <div className="dx-dropdown" ref={ref}>
      <button
        type="button"
        className={`dx-icon-btn ${withLabel ? 'dx-icon-btn-labeled' : ''}`}
        onClick={toggle}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Notifications"
      >
        <Icon name="notifications" size={withLabel ? 22 : 20} />
        {unread > 0 ? <span className="dx-badge-count">{unread > 999 ? '999+' : unread}</span> : null}
        {withLabel ? <span className="dx-icon-btn-label">Notification</span> : null}
      </button>
      {open ? (
        <div className="dx-menu dx-menu-notifications" role="menu">
          {replies.length ? (
            <>
              <div className="dx-menu-header">Client replies ({replies.length})</div>
              {replies.map((r) => (
                <Link key={r.id} to={bidPath(r.bidId, 'email')} className="dx-menu-item dx-notification" onClick={() => setOpen(false)}>
                  <div className="dx-notification-when">{formatLogWhen(r.at)}</div>
                  <div>
                    <strong>{[r.code, ...r.projectIds].join(' / ')}</strong> &middot; {r.client}
                  </div>
                  <div className="text-truncate">{r.snippet}</div>
                </Link>
              ))}
              <div className="dx-menu-divider" />
            </>
          ) : null}
          {alerts.length ? (
            <>
              <div className="dx-menu-header d-flex align-items-center justify-content-between">
                <span>Bidding &amp; orders ({alerts.length})</span>
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => readAlert('all')}>
                  Mark all read
                </button>
              </div>
              {alerts.slice(0, 8).map((n) => (
                <Link
                  key={n.id}
                  to={n.tab === 'order' && n.projectId ? orderPath(n.projectId) : n.bidId ? bidPath(n.bidId, n.tab === 'order' ? 'project' : n.tab || 'email') : '#'}
                  className="dx-menu-item dx-notification"
                  onClick={() => {
                    readAlert([n.id]);
                    setOpen(false);
                  }}
                >
                  <div className="dx-notification-when">
                    {formatLogWhen(n.at)}
                    {n.by ? ` · ${n.by}` : ''}
                  </div>
                  <div>
                    <strong>{n.title}</strong>
                    {n.ref ? <span className="text-muted"> &middot; {n.ref}</span> : null}
                  </div>
                  {n.text ? <div className="text-truncate">{n.text}</div> : null}
                </Link>
              ))}
              {alerts.length > 8 ? <div className="px-3 pb-2 small text-muted">{alerts.length - 8} more</div> : null}
              <div className="dx-menu-divider" />
            </>
          ) : null}
          <div className="dx-menu-header">Recent activity</div>
          {state.loading ? (
            <div className="text-center py-3">
              <span className="spinner-border spinner-border-sm text-secondary" role="status" />
            </div>
          ) : state.error ? (
            <div className="px-3 py-2 text-danger small">{state.error}</div>
          ) : state.items.length === 0 ? (
            <div className="px-3 py-2 text-muted small">No notifications</div>
          ) : (
            state.items.map((n) => (
              <div key={n.id} className="dx-menu-item dx-notification">
                <div className="dx-notification-when">{formatLogWhen(n.at)}</div>
                <div>{summarizeLog(n)}</div>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

export function UserMenu({ withLabel = false }) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, setOpen);
  const { currentUser, switchUser } = useApp();
  return (
    <div className="dx-dropdown" ref={ref}>
      <button
        type="button"
        className={`dx-icon-btn ${withLabel ? 'dx-icon-btn-labeled' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Account"
      >
        <Icon name="person" size={withLabel ? 22 : 20} />
        {withLabel ? <span className="dx-icon-btn-label">Profile</span> : null}
      </button>
      {open ? (
        <div className="dx-menu dx-menu-user" role="menu">
          <div className="dx-menu-header text-truncate" title={currentUser.email}>
            {currentUser.name}
            <div className="font-weight-normal text-muted">{currentUser.role}</div>
          </div>
          <a className="dx-menu-item" href="#" role="menuitem" onClick={(e) => e.preventDefault()}>
            Profile
          </a>
          <a className="dx-menu-item" href="#" role="menuitem" onClick={(e) => e.preventDefault()}>
            Settings
          </a>
          <div className="dx-menu-divider" />
          <div className="dx-menu-header">View as (demo)</div>
          {USERS.map((u) => (
            <button
              key={u.name}
              type="button"
              className="dx-menu-item dx-menu-user-option"
              role="menuitemradio"
              aria-checked={u.name === currentUser.name}
              onClick={() => {
                switchUser(u.name);
                setOpen(false);
              }}
            >
              {u.name} <span className="small">&middot; {u.role}</span>
              {u.name === currentUser.name ? <Icon name="check" size={16} /> : null}
            </button>
          ))}
          <div className="dx-menu-divider" />
          <a className="dx-menu-item" href="#" role="menuitem" onClick={(e) => e.preventDefault()}>
            Logout
          </a>
        </div>
      ) : null}
    </div>
  );
}
