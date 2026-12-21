import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import { followsBid } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { biddingApi, subscribeToReplies } from '../api/biddingApi';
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
      {items.length > MAX_SHOWN ? <div className="dx-bid-popup small">{items.length - MAX_SHOWN} more in Notifications</div> : null}
    </div>
  );
}
