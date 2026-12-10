import { STATUS_BADGE } from '../constants';
import { turnaround } from '../format';

// Compact segment tag (B2B / B2C / Other).
export function SegmentTag({ segment, className = '' }) {
  return <span className={`dx-bid-segment dx-bid-segment-${String(segment).toLowerCase()} ${className}`}>{segment}</span>;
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
