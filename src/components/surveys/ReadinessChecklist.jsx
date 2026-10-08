import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../Icons';
import { ButtonSpinner } from '../ui/States';
import { surveyApi } from '../../api/surveyApi';
import { useApp } from '../../context/AppContext';
import { formFromSurvey } from './form/formState';
import { validateSurvey } from './form/validation';
import { surveyPath } from '../../utils/routes';

const GO_LIVE_FROM = ['Test', 'Ids Awaited', 'On Hold'];

// Pure readiness rules: what still blocks this survey from going live.
export const getReadiness = (survey) => {
  const v = validateSurvey(formFromSurvey(survey));
  const setupErrors = Object.keys(v.fields).filter((k) => k !== 'countries');
  const failingMarket = survey.children.find((c) => v.children[c.code]);
  const untested = survey.children.filter((c) => !survey.testUsers.some((u) => u.code === c.code));
  const items = [
    {
      key: 'setup',
      label: 'Project setup complete',
      ok: setupErrors.length === 0,
      detail: setupErrors.length ? `${setupErrors.length} field(s) need attention` : '',
      action: { label: 'Open Setup', to: 'setup' },
    },
    {
      key: 'markets',
      label: survey.children.length ? 'All markets configured (quota & survey URLs)' : 'At least one market added',
      ok: survey.children.length > 0 && !failingMarket,
      detail: failingMarket ? `${failingMarket.code} needs attention` : survey.children.length ? '' : 'No markets yet',
      action: { label: failingMarket ? `Fix ${failingMarket.code}` : 'Add market', to: failingMarket ? `markets/${failingMarket.code}` : 'markets' },
    },
    {
      key: 'tested',
      label: 'Tested in every market',
      ok: survey.children.length > 0 && untested.length === 0,
      detail: untested.length ? `Not tested: ${untested.map((c) => c.code).join(', ')}` : '',
      action: { label: 'Run test', to: untested.length ? `testing?market=${untested[0].code}` : 'testing' },
    },
    {
      key: 'partners',
      label: 'Partners assigned',
      ok: survey.partners.length > 0,
      detail: survey.partners.length ? `${survey.partners.length} partner(s)` : 'No partners yet',
      action: { label: 'Add partner', to: 'partners/new' },
    },
  ];
  return { items, ready: items.every((i) => i.ok), done: items.filter((i) => i.ok).length };
};

export default function ReadinessChecklist({ survey, onChanged }) {
  const { confirm, toast, currentUser } = useApp();
  const [saving, setSaving] = useState(false);
  const { items, ready, done } = getReadiness(survey);
  const canGoLive = ready && GO_LIVE_FROM.includes(survey.status);

  const goLive = async () => {
    const ok = await confirm({
      title: 'Go live?',
      message: (
        <>
          Change <strong>{survey.projectName}</strong> from <strong>{survey.status}</strong> to <strong>Live</strong>? All{' '}
          {survey.children.length} market(s) start receiving real respondents.
        </>
      ),
      confirmText: 'Yes, go live',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await surveyApi.setStatus(survey.id, null, 'Live', currentUser.name);
      toast('success', `${survey.projectName} is now Live.`);
      onChanged();
    } catch (err) {
      toast('error', `Could not go live: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card dx-inner-card mb-4 dx-readiness">
      <div className="card-body">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <h6 className="dx-section-title mb-0">Readiness</h6>
          <span className="text-muted small">
            {done}/{items.length} done
          </span>
        </div>
        <ul className="list-unstyled mb-3">
          {items.map((i) => (
            <li key={i.key} className={`dx-check-item ${i.ok ? 'ok' : 'todo'}`}>
              <Icon name={i.ok ? 'check' : 'error'} size={18} className="dx-check-icon" />
              <div className="flex-grow-1">
                <div>{i.label}</div>
                {i.detail ? <small className="text-muted">{i.detail}</small> : null}
              </div>
              {!i.ok ? (
                <Link to={`${surveyPath(survey.id)}/${i.action.to}`} className="btn btn-outline-primary btn-sm ml-2 text-nowrap">
                  {i.action.label}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
        {survey.status === 'Live' ? (
          <div className="alert alert-success mb-0 py-2">This survey is live.</div>
        ) : survey.status === 'End' ? (
          <div className="alert alert-secondary mb-0 py-2">This survey has ended.</div>
        ) : (
          <>
            <button type="button" className="btn btn-success btn-block" disabled={!canGoLive || saving} onClick={goLive}>
              {saving ? <ButtonSpinner /> : null}
              Go live
            </button>
            {!ready ? <small className="text-muted d-block mt-1">Complete the checklist to go live.</small> : null}
          </>
        )}
      </div>
    </div>
  );
}
