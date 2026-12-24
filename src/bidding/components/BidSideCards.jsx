import { Link } from 'react-router-dom';
import { formatDateTime, formatLogWhen } from '../../utils/format';
import { formatBidTotal } from '../raiseOrder';
import { BID_STATUS, isClosedBid } from '../constants';
import AssigneeSelect from './AssigneeSelect';
import { StatusBadge, Turnaround } from './BidBits';
import SegmentSelect from './SegmentSelect';

const LOG_BADGE = {
  received: 'badge-info',
  assign: 'badge-secondary',
  status: 'badge-warning',
  specs: 'badge-primary',
  email: 'badge-dark',
  order: 'badge-success',
  reply: 'badge-danger',
  acknowledged: 'badge-info',
};

// Right-hand "Bid details" card on the Bid Email tab.
export function BidInfoCard({ bid, savedSpecs, specsDraft, onChanged, specsPath, now }) {
  return (
    <div className="card dx-inner-card mb-4">
      <div className="card-body">
        <h6 className="dx-section-title">Bid details</h6>
        <dl className="dx-bid-facts">
          <dt>Bid ID</dt>
          <dd className="font-weight-bold">{bid.code}</dd>
          <dt>Client</dt>
          <dd>{bid.client}</dd>
          <dt>Contact</dt>
          <dd className="text-break">
            {bid.contactName || bid.contactEmail}
            {bid.contactName && bid.contactName !== bid.contactEmail && (
              <div className="small text-muted">{bid.contactEmail}</div>
            )}
          </dd>
          <dt>Segment</dt>
          <dd>
            <SegmentSelect id="bid-info-segment" bid={bid} specsDraft={specsDraft} onChanged={onChanged} locked={isClosedBid(bid)} />
          </dd>
          <dt>
            <label htmlFor="bid-info-owner" className="mb-0">
              Assigned To
            </label>
          </dt>
          <dd>
            <AssigneeSelect id="bid-info-owner" bid={bid} onChanged={onChanged} showLock />
          </dd>
          <dt>Status</dt>
          <dd>
            <StatusBadge status={bid.status} reason={bid.statusReason} />
          </dd>
          <dt>Received</dt>
          <dd>
            {formatDateTime(bid.receivedAt)}
            <div>
              <Turnaround bid={bid} now={now} />
            </div>
          </dd>
          <dt>Bid value</dt>
          <dd>{formatBidTotal(savedSpecs)}</dd>
          {bid.orders.length ? (
            <>
              <dt>Orders</dt>
              <dd>{bid.orders.map((o) => o.projectId).join(', ')}</dd>
            </>
          ) : null}
        </dl>
        {isClosedBid(bid) ? (
          <>
            <button type="button" className="btn btn-secondary rounded-pill px-3 btn-block mt-3" disabled aria-disabled="true">
              Specs Closed
            </button>
            <small className="text-muted d-block mt-2">The bid is {BID_STATUS.CLOSED}: no specifications or pricing are needed.</small>
          </>
        ) : (
          <Link to={specsPath} className="btn btn-primary rounded-pill px-3 btn-block mt-3">
            Configure Specs &rarr;
          </Link>
        )}
      </div>
    </div>
  );
}

export function BidActivityCard({ bid, limit = 6 }) {
  const recent = bid.log.slice().sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
  return (
    <div className="card dx-inner-card mb-4">
      <div className="card-body">
        <h6 className="dx-section-title">Recent activity</h6>
        {recent.length === 0 ? (
          <p className="text-muted mb-0">No activity yet.</p>
        ) : (
          <ul className="list-unstyled mb-0 dx-activity">
            {recent.map((e) => (
              <li key={e.id}>
                <div className="d-flex justify-content-between">
                  <span className={`badge ${LOG_BADGE[e.type] || 'badge-secondary'}`}>{e.type}</span>
                  <small className="text-muted">{formatLogWhen(e.at)}</small>
                </div>
                <div className="small mt-1">
                  {e.text} <span className="text-muted">· {e.who}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
