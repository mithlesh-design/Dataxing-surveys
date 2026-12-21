import { countryName } from '../../data/constants';
import { ASSIGN_TARGET_LABEL, durationLabel } from '../../bidding/orders';

const MARKETS_SHOWN = 4;

// Responsiveness summary above the Orders table, for every order matching the applied filters
// (filter by one PM to see that PM's numbers). Time to assign = order generated → first PM assignment.
// "Last 24 hours" counts every order of the marketplace, whatever the filters.
export default function OrderStats({ stats, now }) {
  if (!stats) return null;
  const longestWait = stats.oldestWaitingSince ? Math.max(0, now - new Date(stats.oldestWaitingSince).getTime()) : null;
  const timed = stats.timedCount;
  const { count, markets } = stats.lastDay;
  const more = markets.length - MARKETS_SHOWN;
  const byMarket = markets.slice(0, MARKETS_SHOWN).map((m) => `${m.code} ${m.count}`).join(' · ');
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
      <div className="dx-kpi" role="listitem" title={markets.map((m) => `${countryName(m.code)}: ${m.count}`).join('\n') || undefined}>
        <div className="dx-kpi-label">Last 24 hours</div>
        <div className="dx-kpi-value">{count}</div>
        <div className="dx-kpi-note">{count ? `Marketplace: ${byMarket}${more > 0 ? ` · +${more}` : ''}` : 'No orders raised, all markets'}</div>
      </div>
    </div>
  );
}
