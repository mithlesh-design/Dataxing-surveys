import { useState } from 'react';
import { SURVEY_STATUSES } from '../../data/constants';
import { childNameOf, surveyApi } from '../../api/surveyApi';
import { useApp } from '../../context/AppContext';

// Inline status dropdown (list rows, workspace header, markets). Changes go live only after confirmation.
export default function StatusSelect({ survey, child, onChanged, className = '', label }) {
  const { confirm, toast, currentUser } = useApp();
  const [saving, setSaving] = useState(false);
  const current = child ? child.status : survey.status;
  const name = child ? child.projectName || childNameOf(survey, child) : survey.projectName;

  const change = async (e) => {
    const next = e.target.value;
    if (!next || next === current) return;
    const cascade = !child && survey.children.some((c) => c.status !== next);
    const ok = await confirm({
      title: 'Change survey status?',
      message: (
        <>
          Change <strong>{name}</strong> from <strong>{current}</strong> to <strong>{next}</strong>?
          {cascade ? <div className="mt-2 text-muted small">This also updates all {survey.children.length} child market(s).</div> : null}
          {next === 'Live' ? <div className="mt-2 text-muted small">Live surveys start receiving real respondents.</div> : null}
          {next === 'End' ? <div className="mt-2 text-muted small">Ended surveys stop accepting respondents.</div> : null}
        </>
      ),
      confirmText: 'Yes, change',
      variant: next === 'End' ? 'danger' : 'primary',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await surveyApi.setStatus(survey.id, child ? child.id : null, next, currentUser.name);
      toast('success', `${name} is now ${next}.`);
      onChanged();
    } catch (err) {
      toast('error', `Could not update status: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`dx-status-cell ${className}`}>
      {label ? <span className="dx-status-label">{label}</span> : null}
      <select
        className="form-control form-control-sm dx-status-select"
        value={current}
        onChange={change}
        disabled={saving}
        aria-label={`Status of ${name}`}
      >
        <option value="" disabled>
          --Choose--
        </option>
        {SURVEY_STATUSES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {saving ? <span className="spinner-border spinner-border-sm text-secondary dx-status-spinner" role="status" /> : null}
    </div>
  );
}
