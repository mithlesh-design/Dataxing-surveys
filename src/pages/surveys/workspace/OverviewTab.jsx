import { Link, useOutletContext } from 'react-router-dom';
import { InfoGrid, RedirectLinks, detailRows } from '../../../components/surveys/SurveyInfo';
import StatusSelect from '../../../components/surveys/StatusSelect';
import SummaryCards from '../../../components/surveys/SummaryCards';
import { totalQuota } from '../../../api/surveyApi';
import { countryName, isPanelCountry } from '../../../data/constants';
import { aggregateHits, HIT, irPct } from '../../../utils/stats';
import { fixed2, formatLogWhen } from '../../../utils/format';
import { ACTION_BADGE, isChildLogEntry, summarizeLog } from '../../../utils/changeLog';
import { childPath } from '../../../utils/routes';

// In a child project everything (markets, summary cards, activity) is scoped to that one market.
export default function OverviewTab() {
  const { survey, child, reload, basePath } = useOutletContext();
  const markets = child ? [child] : survey.children;
  const stats = child ? aggregateHits(survey.hits, (h) => h[HIT.CODE] === child.code) : aggregateHits(survey.hits);
  const quota = child ? Number(child.clientQuota) || 0 : totalQuota(survey);
  const log = child ? survey.changeLog.filter((e) => isChildLogEntry(survey, child, e)) : survey.changeLog;
  const recent = log.slice().sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 5);

  return (
    <div className="row">
      <div className="col-lg-8">
        <div className="card dx-inner-card mb-4">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="dx-section-title mb-0">Survey details</h6>
              <Link to={`${basePath}/setup`} className="btn btn-link btn-sm p-0">
                Edit setup
              </Link>
            </div>
            <InfoGrid rows={detailRows(survey, child)} />
          </div>
        </div>

        <div className="card dx-inner-card mb-4">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="dx-section-title mb-0">{child ? 'Market' : 'Markets'}</h6>
              <Link to={`${basePath}/markets`} className="btn btn-link btn-sm p-0">
                {child ? 'Manage market' : 'Manage markets'}
              </Link>
            </div>
            {markets.length === 0 ? (
              <p className="text-muted mb-0">
                No markets yet. <Link to={`${basePath}/markets`}>Add a market</Link> to start fieldwork.
              </p>
            ) : (
              <div className="table-responsive">
                <table className="table table-sm table-bordered dx-table mb-0">
                  <thead>
                    <tr>
                      <th>Market</th>
                      <th style={{ minWidth: 120 }}>Status</th>
                      <th>Quota</th>
                      <th>Completes</th>
                      <th>Hits</th>
                      <th>IR %</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {markets.map((c) => {
                      const s = aggregateHits(survey.hits, (h) => h[HIT.CODE] === c.code);
                      const label = (
                        <>
                          <strong>{c.code}</strong> {countryName(c.code)}
                        </>
                      );
                      return (
                        <tr key={c.id}>
                          <td>
                            {child ? label : <Link to={childPath(survey.id, c.code)} title="Open child project">{label}</Link>}
                            {isPanelCountry(c.code) ? <span className="badge badge-primary dx-panel-badge">panel</span> : null}
                          </td>
                          <td>
                            <StatusSelect survey={survey} child={c} onChanged={reload} />
                          </td>
                          <td>{c.clientQuota}</td>
                          <td>{s.completes}</td>
                          <td>{s.hits}</td>
                          <td>{fixed2(irPct(s))}</td>
                          <td className="text-right text-nowrap">
                            <Link to={child ? `${basePath}/markets` : `${basePath}/markets/${c.code}`} className="btn btn-outline-primary btn-sm mr-1">
                              Configure
                            </Link>
                            <Link to={child ? `${basePath}/testing` : `${basePath}/testing?market=${c.code}`} className="btn btn-outline-info btn-sm">
                              Test
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <details className="card dx-inner-card mb-4 dx-collapsible">
          <summary className="card-body py-3">
            <span className="dx-section-title">Client redirect links</span>
            <small className="text-muted ml-2">Share with the survey provider</small>
          </summary>
          <div className="card-body pt-0">
            <RedirectLinks survey={survey} />
          </div>
        </details>
      </div>

      <div className="col-lg-4">
        <SummaryCards stats={stats} quota={quota} startDate={survey.startDate} endDate={survey.endDate} />
        <div className="card dx-inner-card mb-4">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="dx-section-title mb-0">Recent activity</h6>
              <Link to={`${basePath}/activity`} className="btn btn-link btn-sm p-0">
                View all
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="text-muted mb-0">No activity yet.</p>
            ) : (
              <ul className="list-unstyled mb-0 dx-activity">
                {recent.map((e) => (
                  <li key={e.id}>
                    <div className="d-flex justify-content-between">
                      <span className={`badge ${ACTION_BADGE[e.action] || 'badge-secondary'}`}>{e.action}</span>
                      <small className="text-muted">{formatLogWhen(e.at)}</small>
                    </div>
                    <div className="small mt-1">{summarizeLog(e)}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
