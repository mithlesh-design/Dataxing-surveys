import { STATUS_BADGE } from '../constants';
import { turnaround } from '../format';

// Compact segment tags (B2B / B2C / Other), one per segment.
export function SegmentTags({ segments, className = '' }) {
  return (
    <span className={`dx-bid-segments ${className}`}>
      {(segments || []).map((s) => (
        <span key={s} className={`dx-bid-segment dx-bid-segment-${s.toLowerCase()}`}>
          {s}
        </span>
      ))}
    </span>
  );
}

// Dot after the Bid ID of a newly received bid; it goes once the bid is assigned (see format.isNewBid).
export const NEW_BID_TITLE = 'New bid: not assigned yet';
export function NewBidDot() {
  return <span className="dx-bid-new-dot" role="img" aria-label={NEW_BID_TITLE} title={NEW_BID_TITLE} />;
}

// "2 new replies" on bids with client replies the user has not opened.
export function NewReplies({ count, className = '' }) {
  if (!count) return null;
  return <span className={`badge badge-danger dx-bid-new-replies ${className}`}>{count === 1 ? 'New reply' : `${count} new replies`}</span>;
}

// Response-time indicator for a bid (see format.turnaround).
export function Turnaround({ bid, now }) {
  const t = turnaround(bid, now);
  return <span className={`dx-bid-tat dx-bid-tat-${t.tone}`}>{t.label}</span>;
}

export function StatusBadge({ status, reason }) {
  return (
    <span className="d-inline-flex align-items-center flex-wrap">
      <span className={`badge ${STATUS_BADGE[status] || 'badge-secondary'}`}>{status}</span>
      {reason ? <span className="badge badge-light dx-bid-reason-badge ml-1">{reason}</span> : null}
    </span>
  );
}
