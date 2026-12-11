import { ASSIGN_TARGET_LABEL, durationLabel } from '../../bidding/orders';

// Responsiveness summary above the Orders table, for every order matching the applied filters
// (filter by one PM to see that PM's numbers). Time to assign = order generated → first PM assignment.
export default function OrderStats({ stats, now }) {
  if (!stats) return null;
  const longestWait = stats.oldestWaitingSince ? Math.max(0, now - new Date(stats.oldestWaitingSince).getTime()) : null;
  const timed = stats.timedCount;
  return (
    <div className="dx-kpis dx-ord-kpis" role="list" aria-label="Order summary">
      <div className="dx-kpi" role="listitem">
        <div className="dx-kpi-label">Orders</div>
        <div className="dx-kpi-value">{stats.total}</div>
        <div className="dx-kpi-note">Matching the filters</div>
      </div>
      <div className={`dx-kpi ${stats.unassigned ? 'dx-ord-kpi-alert' : ''}`} role="listitem">
        <div className="dx-kpi-label">Unassigned</div>
        <div className="dx-kpi-value">{stats.unassigned}</div>
        <div className="dx-kpi-note">{longestWait !== null ? `Longest waiting ${durationLabel(longestWait)}` : 'No order is waiting'}</div>
      </div>
      <div className="dx-kpi" role="listitem">
        <div className="dx-kpi-label">Assigned</div>
        <div className="dx-kpi-value">{stats.assigned}</div>
        <div className="dx-kpi-note">{stats.total ? `${Math.round((stats.assigned / stats.total) * 100)}% of orders` : '—'}</div>
      </div>
      <div className="dx-kpi dx-kpi-wide" role="listitem" title={ASSIGN_TARGET_LABEL}>
        <div className="dx-kpi-label">Avg time to assign</div>
        <div className="dx-kpi-value">{timed ? durationLabel(stats.avgAssignMs) : '—'}</div>
        <div className="dx-kpi-note">
          {timed
            ? `${timed} order${timed === 1 ? '' : 's'} · fastest ${durationLabel(stats.fastestAssignMs)} · slowest ${durationLabel(stats.slowestAssignMs)}`
            : 'No order has been assigned yet'}
        </div>
      </div>
    </div>
  );
}
