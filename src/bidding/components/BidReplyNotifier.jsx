import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import { followsBid } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { orderPath } from '../../orders/paths';
import { biddingApi, subscribeToNotifications, subscribeToReplies } from '../api/biddingApi';
import { REPLY_CHECK_SECONDS } from '../constants';
import { bidPath } from '../paths';
import '../bidding.css';

const MAX_SHOWN = 3;

/**
 * Watches the inbox while the app is open and pops up a card when a client answers on a bid's email thread, on any
 * page. A card stays until it is opened or dismissed; the reply itself stays unread (bell, Bids Q) until the thread
 * is opened.
 */
export default function BidReplyNotifier() {
  const { currentUser } = useApp();
  const { pathname } = useLocation();
  const [items, setItems] = useState([]);
  // Read inside the timer without restarting it.
  const latest = useRef({ user: currentUser, pathname });
  latest.current = { user: currentUser, pathname };

  useEffect(() => {
    const check = async () => {
      try {
        const replies = await biddingApi.checkInbox();
        const { user, pathname: path } = latest.current;
        // A thread that is open on screen already shows the new reply.
        const fresh = replies.filter((r) => followsBid(user, r) && path !== bidPath(r.bidId, 'email'));
        if (fresh.length) setItems((list) => [...fresh, ...list]);
      } catch {
        // Try again at the next check.
      }
    };
    check();
    const timer = setInterval(check, REPLY_CHECK_SECONDS * 1000);
    return () => clearInterval(timer);
  }, []);

  // Cards belong to the user they were shown to.
  useEffect(() => setItems([]), [currentUser.name]);

  // Replies read in the meantime (the thread was opened another way) need no card.
  const dropRead = useCallback(() => {
    biddingApi
      .unreadReplies(currentUser.name)
      .then((unread) => setItems((list) => list.filter((i) => unread.some((u) => u.id === i.id))))
      .catch(() => {});
  }, [currentUser.name]);
  useEffect(() => subscribeToReplies(dropRead), [dropRead]);

  const dismiss = (id) => setItems((list) => list.filter((i) => i.id !== id));

  // New Bidding / order notifications for this user (spec changes, approvals, notes...) pop up once each; they stay
  // in the bell until read. Those that were there when the app opened only show in the bell.
  const [alerts, setAlerts] = useState([]);
  const known = useRef(null);
  useEffect(() => {
    known.current = null;
    setAlerts([]);
    let live = true;
    const check = () =>
      biddingApi
        .notifications(currentUser.name)
        .then((list) => {
          if (!live) return;
          if (!known.current) {
            known.current = new Set(list.map((n) => n.id));
            return;
          }
          const fresh = list.filter((n) => !known.current.has(n.id));
          fresh.forEach((n) => known.current.add(n.id));
          const unreadIds = new Set(list.map((n) => n.id));
          setAlerts((current) => [...fresh, ...current.filter((a) => unreadIds.has(a.id))]);
        })
        .catch(() => {});
    check();
    const off = subscribeToNotifications(check);
    return () => {
      live = false;
      off();
    };
  }, [currentUser.name]);
  const dismissAlert = (id) => setAlerts((list) => list.filter((a) => a.id !== id));
  const openAlert = (n) => {
    dismissAlert(n.id);
    biddingApi.markNotificationsRead([n.id], currentUser.name).catch(() => {});
  };
  const alertPath = (n) => (n.tab === 'order' && n.projectId ? orderPath(n.projectId) : bidPath(n.bidId, n.tab === 'order' ? 'project' : n.tab || 'email'));
  const shownAlerts = alerts.slice(0, Math.max(0, MAX_SHOWN - Math.min(items.length, MAX_SHOWN)));

  return (
    <div className="dx-bid-popups" role="status" aria-live="polite">
      {items.slice(0, MAX_SHOWN).map((r) => (
        <div key={r.id} className="dx-bid-popup">
          <div className="dx-bid-popup-head">
            <Icon name="mail" size={18} />
            <strong>New client reply</strong>
            <button type="button" className="close" aria-label="Dismiss" onClick={() => dismiss(r.id)}>
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
          <div className="dx-bid-popup-ref">{[r.code, ...r.projectIds].join(' / ')}</div>
          <div className="small text-muted">
            {r.from}, {r.client} &middot; {formatDateTime(r.at)}
          </div>
          <div className="dx-bid-popup-text">{r.snippet}</div>
          <Link to={bidPath(r.bidId, 'email')} className="btn btn-primary btn-sm" onClick={() => dismiss(r.id)}>
            Open conversation
          </Link>
        </div>
      ))}
      {shownAlerts.map((n) => (
        <div key={n.id} className="dx-bid-popup dx-bid-popup-alert">
          <div className="dx-bid-popup-head">
            <Icon name="notifications" size={18} />
            <strong>{n.title}</strong>
            <button type="button" className="close" aria-label="Dismiss" onClick={() => dismissAlert(n.id)}>
              <span aria-hidden="true">&times;</span>
            </button>
          </div>
          {n.ref ? <div className="dx-bid-popup-ref">{n.ref}</div> : null}
          <div className="small text-muted">
            {n.by ? `${n.by} · ` : ''}
            {formatDateTime(n.at)}
          </div>
          {n.text ? <div className="dx-bid-popup-text">{n.text}</div> : null}
          {n.bidId ? (
            <Link to={alertPath(n)} className="btn btn-primary btn-sm" onClick={() => openAlert(n)}>
              Open
            </Link>
          ) : null}
        </div>
      ))}
      {items.length + alerts.length > MAX_SHOWN ? <div className="dx-bid-popup small">{items.length + alerts.length - MAX_SHOWN} more in Notifications</div> : null}
    </div>
  );
}
