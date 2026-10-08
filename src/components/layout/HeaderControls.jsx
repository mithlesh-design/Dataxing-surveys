import { useEffect, useRef, useState } from 'react';
import Icon from '../Icons';
import { HEADER_COUNTRIES } from '../../data/constants';
import { useApp } from '../../context/AppContext';
import { activityApi } from '../../api/activityApi';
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
  const ref = useOutsideClose(open, setOpen);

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
        {state.unread > 0 ? <span className="dx-badge-count">{state.unread > 999 ? '999+' : state.unread}</span> : null}
        {withLabel ? <span className="dx-icon-btn-label">Notification</span> : null}
      </button>
      {open ? (
        <div className="dx-menu dx-menu-notifications" role="menu">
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
  const { currentUser } = useApp();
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
          </div>
          <a className="dx-menu-item" href="#" role="menuitem" onClick={(e) => e.preventDefault()}>
            Profile
          </a>
          <a className="dx-menu-item" href="#" role="menuitem" onClick={(e) => e.preventDefault()}>
            Settings
          </a>
          <div className="dx-menu-divider" />
          <a className="dx-menu-item" href="#" role="menuitem" onClick={(e) => e.preventDefault()}>
            Logout
          </a>
        </div>
      ) : null}
    </div>
  );
}
