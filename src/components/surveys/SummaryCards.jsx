import { dropoutPct, irPct } from '../../utils/stats';
import { fixed2, formatDate, parseYmd } from '../../utils/format';

const DAY = 86400000;

const fieldWindowNote = (startDate, endDate) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = parseYmd(startDate);
  const end = parseYmd(endDate);
  if (start && start > today) return `Starts in ${Math.round((start - today) / DAY)} day(s)`;
  if (end && end < today) return `Ended ${Math.round((today - end) / DAY)} day(s) ago`;
  if (end) return `${Math.round((end - today) / DAY)} day(s) left`;
  return '';
};

// Project summary cards on the Overview tab. `stats` comes from aggregateHits (whole project or one market).
export default function SummaryCards({ stats: s, quota, startDate, endDate }) {
  const progress = quota ? Math.min(100, (s.completes / quota) * 100) : 0;
  return (
    <div className="dx-kpis dx-kpis-panel" role="list" aria-label="Project summary">
      <div className="dx-kpi" role="listitem">
        <div className="dx-kpi-label">Completes</div>
        <div className="dx-kpi-value">{s.completes}</div>
        <div className="progress dx-kpi-progress" aria-hidden="true">
          <div className="progress-bar bg-success" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="dx-kpi" role="listitem">
        <div className="dx-kpi-label">Quota</div>
        <div className="dx-kpi-value">{quota}</div>
        <div className="dx-kpi-note">{quota ? `${Math.round(progress)}% complete` : 'No quota set'}</div>
      </div>
      <div className="dx-kpi" role="listitem">
        <div className="dx-kpi-label">Hits</div>
        <div className="dx-kpi-value">{s.hits}</div>
      </div>
      <div className="dx-kpi" role="listitem">
        <div className="dx-kpi-label">IR %</div>
        <div className="dx-kpi-value">{fixed2(irPct(s))}</div>
      </div>
      <div className="dx-kpi" role="listitem">
        <div className="dx-kpi-label">Dropout %</div>
        <div className="dx-kpi-value">{fixed2(dropoutPct(s))}</div>
      </div>
      <div className="dx-kpi" role="listitem">
        <div className="dx-kpi-label">Median LOI</div>
        <div className="dx-kpi-value">
          {fixed2(s.medianLoi)} <small>min</small>
        </div>
      </div>
      <div className="dx-kpi dx-kpi-wide" role="listitem">
        <div className="dx-kpi-label">Field window</div>
        <div className="dx-kpi-value dx-kpi-dates">
          {formatDate(startDate)} &ndash; {formatDate(endDate)}
        </div>
        <div className="dx-kpi-note">{fieldWindowNote(startDate, endDate)}</div>
      </div>
    </div>
  );
}
