import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PM_NAMES } from '../../data/constants';
import { formatDateTime } from '../../utils/format';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../api/biddingApi';
import { PM_INBOX, UNASSIGNED } from '../constants';
import { durationLabel, orderTypeLabel } from '../orders';
import { bidPath } from '../paths';
import { orderPath } from '../../orders/paths';

function AssignmentCell({ order, readOnly, onChanged }) {
  const { toast, currentUser } = useApp();
  const [saving, setSaving] = useState(false);
  const change = async (e) => {
    const pm = e.target.value === UNASSIGNED ? '' : e.target.value;
    setSaving(true);
    try {
      const saved = await biddingApi.assignOrder(order.id, pm, currentUser.name);
      toast('success', pm ? `${order.projectId} assigned to ${pm}, who gets an email about it.` : `${order.projectId} is back in the ${PM_INBOX} queue.`);
      onChanged(saved);
    } catch (err) {
      toast('error', `Could not update assignment: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="dx-bid-assign">
      <span className={`badge ${order.pmName ? 'badge-success' : 'badge-secondary'}`}>{order.pmName ? 'Assigned' : 'Unassigned'}</span>
      <div className="dx-status-cell">
        <select
          className="form-control form-control-sm dx-status-select"
          value={order.pmName || UNASSIGNED}
          onChange={change}
          disabled={saving || readOnly}
          aria-label={`PM for ${order.projectId}`}
        >
          <option value={UNASSIGNED}>Unassigned</option>
          {PM_NAMES.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        {saving ? <span className="spinner-border spinner-border-sm text-secondary dx-status-spinner" role="status" /> : null}
      </div>
    </div>
  );
}

// Preview of the PM team's order queue (every raised order). Rows of the current bid are highlighted.
export default function OrderQueue({ orders, currentBidId, highlightId, readOnly = false, onChanged }) {
  if (!orders.length) return <p className="text-muted mb-0">No orders have been raised yet.</p>;
  return (
    <div className="table-responsive">
      <table className="table table-sm table-bordered dx-table mb-0 dx-bid-queue">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Project ID</th>
            <th scope="col">Bid ID</th>
            <th scope="col">Client</th>
            <th scope="col">Methodology</th>
            <th scope="col" style={{ minWidth: 230 }}>
              Assignment
            </th>
            <th scope="col">Time Received</th>
            <th scope="col">Assigned Time</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o, i) => (
            <tr key={o.id} className={o.id === highlightId ? 'dx-row-highlight' : o.bidId === currentBidId ? 'dx-bid-queue-own' : ''}>
              <td>{i + 1}</td>
              <td className="text-nowrap font-weight-bold">
                <Link to={orderPath(o.projectId)} title={`Open ${o.projectId} in Orders`}>
                  {o.projectId}
                </Link>
              </td>
              <td className="text-nowrap">
                {o.bidId === currentBidId ? o.bidCode : <Link to={bidPath(o.bidId, 'project')}>{o.bidCode}</Link>}
              </td>
              <td>{o.client}</td>
              <td className="text-center">
                <span className="badge badge-dark dx-bid-type-badge" title={orderTypeLabel(o)}>
                  {orderTypeLabel(o)}
                </span>
              </td>
              <td>
                <AssignmentCell order={o} readOnly={readOnly} onChanged={onChanged} />
              </td>
              <td className="text-nowrap">{formatDateTime(o.receivedAt)}</td>
              <td className="text-nowrap">
                {o.assignedAt ? formatDateTime(o.assignedAt) : '—'}
                {o.pmName && Number.isFinite(o.assignDurationMs) ? (
                  <div className="dx-bid-subnote">Assigned in {durationLabel(o.assignDurationMs)}</div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
