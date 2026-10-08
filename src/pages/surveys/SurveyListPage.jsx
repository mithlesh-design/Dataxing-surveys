import { Fragment, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageTitle from '../../components/ui/PageTitle';
import Icon from '../../components/Icons';
import { ButtonTabs } from '../../components/ui/Tabs';
import SurveyFilters from '../../components/surveys/SurveyFilters';
import SurveyTableCard from '../../components/surveys/SurveyTableCard';
import StatusSelect from '../../components/surveys/StatusSelect';
import useSurveyList from '../../hooks/useSurveyList';
import { SURVEY_STATUSES, countryName, isPanelCountry } from '../../data/constants';
import { dropoutPct, irPct } from '../../utils/stats';
import { fixed2, formatDate } from '../../utils/format';
import { createSurveyPath, surveyPath } from '../../utils/routes';

const COLUMNS_KEY = 'dx-list-columns';

const completePoints = (r) => (r.isChild && isPanelCountry(r.code) && Number(r.completePoints) ? r.completePoints : '—');

// [label, value(row), fullOnly]
const STAT_COLUMNS = [
  ['Client Quota', (r) => r.clientQuota],
  ['Complete', (r) => r.stats.completes],
  ['Terminate', (r) => r.stats.terminates],
  ['Quotafull', (r) => r.stats.overQuota],
  ['Quality Terminate', (r) => r.stats.qualityTerm, true],
  ['PQ Terminated', (r) => r.stats.pqTerminated, true],
  ['Verisoul Blocked', (r) => r.stats.verisoulBlocked, true],
  ['Hits', (r) => r.stats.hits],
  ['Dropouts%', (r) => (r.stats.hits ? fixed2(dropoutPct(r.stats)) : '0')],
  ['IR %', (r) => fixed2(irPct(r.stats))],
  ['Median LOI', (r) => fixed2(r.stats.medianLoi)],
  ['Complete Points', completePoints, true],
];

const EXPORT_COLUMNS = [
  { label: 'Project Name', value: (r) => r.projectName },
  { label: 'Project Id', value: (r) => (r.isChild ? r.parent.projectId : r.projectId) },
  { label: 'Country', value: (r) => (r.isChild ? r.countryName : '-') },
  { label: 'Survey Unique Id', value: (r) => (r.isChild ? r.parent.surveyUniqueId : r.surveyUniqueId) },
  { label: 'Client', value: (r) => (r.isChild ? r.parent.client : r.client) },
  { label: 'Status', value: (r) => r.status },
  { label: 'PM', value: (r) => (r.isChild ? r.parent.pmName : r.pmName) },
  ...STAT_COLUMNS.map(([label, fn]) => ({ label, value: fn })),
  { label: 'Start Date', value: (r) => formatDate(r.isChild ? r.parent.startDate : r.startDate) },
  { label: 'End Date', value: (r) => formatDate(r.isChild ? r.parent.endDate : r.endDate) },
];

const readColumns = () => {
  try {
    return localStorage.getItem(COLUMNS_KEY) === 'full' ? 'full' : 'summary';
  } catch {
    return 'summary';
  }
};

// Single hub for the survey lifecycle: scheduling (status), monitoring (fieldwork) and entry to each survey's workspace.
export default function SurveyListPage() {
  const navigate = useNavigate();
  const list = useSurveyList({ exportColumns: EXPORT_COLUMNS, exportName: 'surveys' });
  const [columnsMode, setColumnsMode] = useState(readColumns);
  const columns = STAT_COLUMNS.filter(([, , fullOnly]) => columnsMode === 'full' || !fullOnly);

  const changeColumns = (mode) => {
    setColumnsMode(mode);
    try {
      localStorage.setItem(COLUMNS_KEY, mode);
    } catch {
      // ignore
    }
  };

  const counts = list.statusCounts || {};
  const statusTabs = [{ value: '', label: 'All' }, ...SURVEY_STATUSES.map((s) => ({ value: s, label: s === 'End' ? 'Ended' : s }))].map((t) => ({
    ...t,
    count: list.loaded ? counts[t.value] ?? 0 : undefined,
  }));

  return (
    <>
      <PageTitle
        title="Surveys"
        action={
          <button type="button" className="btn btn-primary dx-create-btn" onClick={() => navigate(createSurveyPath())}>
            <Icon name="add" size={18} />
            Create Survey
          </button>
        }
      />

      <SurveyFilters
        title="Filter"
        showUniqueId
        showStatus={false}
        values={list.draft}
        onChange={list.setDraft}
        onApply={list.apply}
        onClear={list.clear}
        onExport={list.exportCsv}
        exporting={list.exporting}
        busy={list.loading && !list.loaded}
      />

      <ButtonTabs items={statusTabs} value={list.applied.status} onChange={list.setStatusTab} label="Survey status" />

      <SurveyTableCard
        list={list}
        toolbar={
          <div className="btn-group btn-group-sm dx-columns-toggle" role="group" aria-label="Columns">
            <button type="button" className={`btn ${columnsMode === 'summary' ? 'btn-dark' : 'btn-outline-dark'}`} onClick={() => changeColumns('summary')}>
              Summary
            </button>
            <button type="button" className={`btn ${columnsMode === 'full' ? 'btn-dark' : 'btn-outline-dark'}`} onClick={() => changeColumns('full')}>
              All fieldwork
            </button>
          </div>
        }
      >
        <table className="table table-sm table-bordered dx-table dx-schedule-table mb-0">
          <thead>
            <tr>
              <th>Project Name</th>
              <th>Project Id</th>
              <th>Country</th>
              <th>Survey Unique Id</th>
              <th>Client</th>
              <th className="text-center" style={{ minWidth: 112 }}>
                Status
              </th>
              <th>PM</th>
              {columns.map(([label]) => (
                <th key={label}>{label}</th>
              ))}
              <th>Start Date</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((s) => {
              const open = list.expanded.has(s.id);
              return (
                <Fragment key={s.id}>
                  <tr>
                    <td className="dx-name-cell">
                      <button
                        type="button"
                        className="dx-expander"
                        onClick={() => list.toggleExpanded(s.id)}
                        aria-expanded={open}
                        aria-label={`${open ? 'Collapse' : 'Expand'} ${s.projectName} markets`}
                      >
                        {open ? '▼' : '▶'}
                      </button>
                      <Link to={surveyPath(s.id)} className="dx-link-btn">
                        {s.projectName}
                      </Link>
                    </td>
                    <td>{s.projectId}</td>
                    <td title={s.children.map((c) => countryName(c.code)).join(', ')}>{s.children.map((c) => c.code).join(', ')}</td>
                    <td>{s.surveyUniqueId}</td>
                    <td>{s.client}</td>
                    <td>
                      <StatusSelect survey={s} onChanged={list.reload} />
                    </td>
                    <td>{s.pmName}</td>
                    {columns.map(([label, fn]) => (
                      <td key={label}>{fn(s)}</td>
                    ))}
                    <td>{formatDate(s.startDate)}</td>
                  </tr>
                  {open
                    ? s.children.map((c) => (
                        <tr key={c.id} className="dx-child-row-tr">
                          <td className="dx-name-cell dx-child-cell">
                            <span className="dx-tree">{'└'}</span>
                            <Link to={surveyPath(s.id, `markets/${c.code}`)} className="dx-link-btn">
                              {c.projectName}
                            </Link>
                          </td>
                          <td>{s.projectId}</td>
                          <td>{countryName(c.code)}</td>
                          <td>{s.surveyUniqueId}</td>
                          <td>{s.client}</td>
                          <td>
                            <StatusSelect survey={s} child={c} onChanged={list.reload} />
                          </td>
                          <td>{s.pmName}</td>
                          {columns.map(([label, fn]) => (
                            <td key={label}>{fn({ ...c, isChild: true })}</td>
                          ))}
                          <td>{formatDate(s.startDate)}</td>
                        </tr>
                      ))
                    : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </SurveyTableCard>
    </>
  );
}
