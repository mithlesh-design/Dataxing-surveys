import { useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ChangeLogCard } from '../../../components/surveys/details/InsightCards';
import { childNameOf } from '../../../api/surveyApi';

const ACTIONS = ['create', 'update', 'status_change', 'delete', 'partner_add', 'partner_update', 'partner_remove'];

export default function ActivityTab() {
  const { survey } = useOutletContext();
  const [action, setAction] = useState('');
  const [scope, setScope] = useState('');

  // Scope = whole project, or one market (entries targeting that child survey).
  const entries = useMemo(
    () =>
      survey.changeLog.filter((e) => {
        if (action && e.action !== action) return false;
        if (scope === '__project') return !survey.children.some((c) => e.target === childNameOf(survey, c));
        if (scope) return e.target === scope || e.target.startsWith(`${scope}_`);
        return true;
      }),
    [survey, action, scope],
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
      <select className="form-control form-control-sm" aria-label="Filter by market" value={scope} onChange={(e) => setScope(e.target.value)}>
        <option value="">All markets</option>
        <option value="__project">Project-level only</option>
        {survey.children.map((c) => (
          <option key={c.id} value={childNameOf(survey, c)}>
            {c.code} &mdash; {childNameOf(survey, c)}
          </option>
        ))}
      </select>
    </div>
  );

  return <ChangeLogCard entries={entries} limit={null} title={`Change log (${entries.length})`} toolbar={toolbar} />;
}
