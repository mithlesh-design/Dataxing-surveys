import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ChangeLogCard } from '../../../components/surveys/details/InsightCards';
import { childNameOf } from '../../../api/surveyApi';
import { isChildLogEntry } from '../../../utils/changeLog';

const ACTIONS = ['create', 'update', 'status_change', 'delete', 'partner_add', 'partner_update', 'partner_remove'];

export default function ActivityTab() {
  const { survey, child } = useOutletContext();
  const [action, setAction] = useState('');
  const [scope, setScope] = useState('');

  // Scope = whole project, or one market (entries targeting that child survey). A child project only shows its own entries.
  const entries = useMemo(
    () =>
      survey.changeLog.filter((e) => {
        if (child && !isChildLogEntry(survey, child, e)) return false;
        if (action && e.action !== action) return false;
        if (scope === '__project') return !survey.children.some((c) => isChildLogEntry(survey, c, e));
        if (scope) return isChildLogEntry(survey, { code: scope }, e);
        return true;
      }),
    [survey, child, action, scope],
  );

  const toolbar = (
    <div className="d-flex flex-wrap dx-activity-filters">
      <select className="form-control form-control-sm mr-2" aria-label="Filter by action" value={action} onChange={(e) => setAction(e.target.value)}>
        <option value="">All actions</option>
        {ACTIONS.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      {child ? null : (
        <select className="form-control form-control-sm" aria-label="Filter by market" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">All markets</option>
          <option value="__project">Project-level only</option>
          {survey.children.map((c) => (
            <option key={c.id} value={c.code}>
              {c.code} &mdash; {childNameOf(survey, c)}
            </option>
          ))}
        </select>
      )}
    </div>
  );

  return <ChangeLogCard entries={entries} limit={null} title={`Change log (${entries.length})`} toolbar={toolbar} />;
}
