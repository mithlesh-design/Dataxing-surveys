import { totalQuota } from '../../api/surveyApi';
import { aggregateHits, dropoutPct, irPct } from '../../utils/stats';
import { fixed2, formatDate, parseYmd } from '../../utils/format';

const DAY = 86400000;

const fieldWindowNote = (survey) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = parseYmd(survey.startDate);
  const end = parseYmd(survey.endDate);
  if (start && start > today) return `Starts in ${Math.round((start - today) / DAY)} day(s)`;
  if (end && end < today) return `Ended ${Math.round((today - end) / DAY)} day(s) ago`;
  if (end) return `${Math.round((end - today) / DAY)} day(s) left`;
  return '';
};

// Survey-level KPIs shown under the workspace header.
export default function KpiStrip({ survey }) {
  const s = aggregateHits(survey.hits);
  const quota = totalQuota(survey);
  const progress = quota ? Math.min(100, (s.completes / quota) * 100) : 0;
  return (
    <div className="dx-kpis" role="list" aria-label="Survey KPIs">
      <div className="dx-kpi dx-kpi-wide" role="listitem">
        <div className="dx-kpi-label">Completes / Quota</div>
        <div className="dx-kpi-value">
          {s.completes} <small>/ {quota}</small>
        </div>
        <div className="progress dx-kpi-progress" aria-hidden="true">
          <div className="progress-bar bg-success" style={{ width: `${progress}%` }} />
        </div>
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
          {formatDate(survey.startDate)} &ndash; {formatDate(survey.endDate)}
        </div>
        <div className="dx-kpi-note">{fieldWindowNote(survey)}</div>
      </div>
    </div>
  );
}
