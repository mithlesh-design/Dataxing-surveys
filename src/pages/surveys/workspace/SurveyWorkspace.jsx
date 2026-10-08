import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useNavigate, useParams } from 'react-router-dom';
import Breadcrumb from '../../../components/ui/Breadcrumb';
import { RouteTabs } from '../../../components/ui/Tabs';
import { ErrorState, Spinner } from '../../../components/ui/States';
import Icon from '../../../components/Icons';
import KpiStrip from '../../../components/surveys/KpiStrip';
import StatusSelect from '../../../components/surveys/StatusSelect';
import { exportAllUsers } from '../../../components/surveys/details/InsightCards';
import { formFromSurvey, toPayload } from '../../../components/surveys/form/formState';
import useSurveyForm from '../../../hooks/useSurveyForm';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import { projectIdOf, surveyApi } from '../../../api/surveyApi';
import { useApp } from '../../../context/AppContext';
import { SURVEYS_PATH, createSurveyPath, surveyPath } from '../../../utils/routes';

const withoutChildren = (form) => JSON.stringify({ ...form, children: null });

/**
 * Full-page survey workspace: header, KPI strip and horizontal tabs for the whole lifecycle.
 * Setup and Markets edit one shared draft (saved together); other tabs act on the saved survey.
 */
export default function SurveyWorkspace() {
  const { surveyId } = useParams();
  const navigate = useNavigate();
  const { toast, confirm, currentUser } = useApp();
  const [state, setState] = useState({ loading: true, error: '', notFound: false, survey: null, options: null });
  const [saving, setSaving] = useState(false);
  const [pageGuard, setPageGuard] = useState({ dirty: false, message: '' });
  const draft = useSurveyForm(null);
  const base = surveyPath(surveyId);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setState((s) => ({ ...s, loading: true, error: '', notFound: false }));
      try {
        const [survey, options] = await Promise.all([surveyApi.get(surveyId), state.options ? Promise.resolve(state.options) : surveyApi.options()]);
        setState({ loading: false, error: '', notFound: false, survey, options });
        return survey;
      } catch (err) {
        if (silent) toast('error', `Could not refresh: ${err.message}`);
        else setState((s) => ({ ...s, loading: false, error: err.message, notFound: err.status === 404 }));
        return null;
      }
    },
    // options are cached after the first load
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [surveyId, toast],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  // Keep the draft in sync with the saved survey whenever there are no local edits.
  useEffect(() => {
    if (state.survey && !draft.dirty) draft.reset(formFromSurvey(state.survey));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.survey]);

  const savedForm = useMemo(() => (state.survey ? formFromSurvey(state.survey) : null), [state.survey]);
  const setupDirty = !!(draft.form && savedForm) && withoutChildren(draft.form) !== withoutChildren(savedForm);
  const marketsDirty = !!(draft.form && savedForm) && JSON.stringify(draft.form.children) !== JSON.stringify(savedForm.children);

  const { bypass } = useUnsavedChanges(draft.dirty || pageGuard.dirty, {
    isAllowed: (path) => !pageGuard.dirty && (path.startsWith(`${base}/setup`) || path.startsWith(`${base}/markets`)),
    onDiscard: () => {
      if (draft.dirty) draft.reset();
      setPageGuard({ dirty: false, message: '' });
    },
    message: pageGuard.dirty ? pageGuard.message : 'You have unsaved changes in Setup / Markets. Leave without saving?',
  });

  const showErrors = () => {
    draft.revealAll();
    if (draft.setupErrorCount) navigate(`${base}/setup`);
    else {
      const failing = draft.form.children.find((c) => draft.validation.children[c.code]);
      navigate(`${base}/markets${failing ? `/${failing.code}` : ''}`);
    }
  };

  const saveDraft = async () => {
    if (draft.validation.count) {
      showErrors();
      return;
    }
    const survey = state.survey;
    setSaving(true);
    draft.setServerError(null);
    try {
      const payload = toPayload(draft.form);
      // Status is owned by the confirmed status controls, never by the draft.
      payload.status = survey.status;
      payload.children = payload.children.map((c) => {
        const saved = c.id && survey.children.find((x) => x.id === c.id);
        return { ...c, status: saved ? saved.status : 'Test' };
      });
      const saved = await surveyApi.update(survey.id, payload, currentUser.name);
      draft.reset(formFromSurvey(saved));
      setState((s) => ({ ...s, survey: saved }));
      toast('success', `${saved.projectName} saved.`);
    } catch (err) {
      draft.setServerError({ message: err.message, field: err.field });
      draft.revealAll();
      if (err.field && err.field !== 'countries') navigate(`${base}/setup`);
      toast('error', 'Changes were not saved.');
    } finally {
      setSaving(false);
    }
  };

  const discardDraft = async () => {
    const ok = await confirm({
      title: 'Discard changes?',
      message: 'All unsaved edits in Setup and Markets will be reverted to the saved survey.',
      confirmText: 'Discard',
      variant: 'danger',
    });
    if (ok) draft.reset();
  };

  const reload = useCallback(() => load(true), [load]);

  if (state.loading && !state.survey) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Surveys', to: SURVEYS_PATH }, { label: 'Loading…' }]} />
        <Spinner className="py-5" label="Loading survey" />
      </>
    );
  }

  if (!state.survey) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Surveys', to: SURVEYS_PATH }, { label: state.notFound ? 'Not found' : 'Error' }]} />
        {state.notFound ? (
          <div className="card dx-inner-card">
            <div className="card-body text-center py-5">
              <h5>Survey not found</h5>
              <p className="text-muted">It may have been deleted, or the link is incorrect.</p>
              <Link to={SURVEYS_PATH} className="btn btn-primary rounded-pill px-3">
                Back to Surveys
              </Link>
            </div>
          </div>
        ) : (
          <ErrorState message={state.error} onRetry={() => load(false)} />
        )}
      </>
    );
  }

  const survey = state.survey;
  const marketCount = draft.form ? draft.form.children.length : survey.children.length;
  const tabs = [
    { to: 'overview', label: 'Overview' },
    {
      to: 'setup',
      label: 'Setup',
      dot: draft.setupErrorCount ? 'danger' : setupDirty ? 'warning' : null,
      dotTitle: draft.setupErrorCount ? 'Needs attention' : 'Unsaved changes',
    },
    {
      to: 'markets',
      label: 'Markets',
      count: marketCount,
      dot: draft.marketErrorCount ? 'danger' : marketsDirty ? 'warning' : null,
      dotTitle: draft.marketErrorCount ? 'Needs attention' : 'Unsaved changes',
    },
    { to: 'partners', label: 'Partners', count: survey.partners.length },
    { to: 'testing', label: 'Testing', count: survey.testUsers.length },
    { to: 'fieldwork', label: 'Fieldwork' },
    { to: 'activity', label: 'Activity', count: survey.changeLog.length },
  ];

  const context = {
    survey,
    options: state.options,
    reload,
    draft,
    saveDraft,
    discardDraft,
    showErrors,
    saving,
    setPageGuard,
    bypass,
    basePath: base,
  };

  return (
    <>
      <Breadcrumb items={[{ label: 'Surveys', to: SURVEYS_PATH }, { label: survey.projectName }]} />
      <div className="dx-title-wrap">
        <div className="dx-title-card dx-workspace-head">
          <div className="dx-workspace-title">
            <h4 className="dx-title">{survey.projectName}</h4>
            <div className="dx-workspace-meta">
              {projectIdOf(survey)} &middot; #{survey.surveyUniqueId} &middot; {survey.client} &middot; PM {survey.pmName} &middot;{' '}
              {survey.children.length} market{survey.children.length === 1 ? '' : 's'}
            </div>
          </div>
          <div className="dx-workspace-actions">
            <StatusSelect survey={survey} onChanged={reload} label="Status" className="dx-head-status" />
            <button type="button" className="btn btn-light btn-sm" onClick={() => navigate(createSurveyPath({ cloneFrom: survey.id }))}>
              <Icon name="copy" size={16} className="mr-1" />
              Group Clone
            </button>
            <button type="button" className="btn btn-light btn-sm" onClick={() => exportAllUsers(survey, null, toast)}>
              <Icon name="download" size={16} className="mr-1" />
              Export All Users
            </button>
          </div>
        </div>
      </div>
      <KpiStrip survey={survey} />
      <RouteTabs items={tabs} label="Survey sections" />
      <div className="dx-tab-panel">
        <Outlet context={context} />
      </div>
    </>
  );
}
