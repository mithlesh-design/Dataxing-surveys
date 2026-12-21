import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useNavigate, useParams } from 'react-router-dom';
import Breadcrumb from '../../../components/ui/Breadcrumb';
import { RouteTabs } from '../../../components/ui/Tabs';
import { ErrorState, Spinner } from '../../../components/ui/States';
import Icon from '../../../components/Icons';
import StatusSelect from '../../../components/surveys/StatusSelect';
import { exportAllUsers, partnerServesMarket } from '../../../components/surveys/details/InsightCards';
import { LAUNCH_KEYS, formFromSurvey, launchSettings, marketSettings, toPayload } from '../../../components/surveys/form/formState';
import useSurveyForm from '../../../hooks/useSurveyForm';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import { childNameOf, emailScheduleStatus, projectIdOf, surveyApi } from '../../../api/surveyApi';
import { countryName, isPanelCountry } from '../../../data/constants';
import { useApp } from '../../../context/AppContext';
import { isChildLogEntry } from '../../../utils/changeLog';
import { biddingApi } from '../../../bidding/api/biddingApi';
import { SURVEYS_PATH, childPath, createSurveyPath, surveyPath } from '../../../utils/routes';

const withoutChildren = (form) => JSON.stringify({ ...form, children: null });
// The market settings / the panel launch settings of every market, to tell which of the two pages has edits.
const partOf = (form, pick) => JSON.stringify(form.children.map(pick));

/**
 * Full-page survey workspace: header and horizontal tabs for the whole lifecycle.
 * With a `childCode` route param it is the child project (one market) workspace: every tab is
 * scoped to that market and a Schedule tab is added.
 * Setup, Markets and the panel launch on Schedule edit one shared draft (saved together); other tabs act on the
 * saved survey.
 */
export default function SurveyWorkspace() {
  const { surveyId, childCode } = useParams();
  const navigate = useNavigate();
  const { toast, confirm, currentUser } = useApp();
  const [state, setState] = useState({ loading: true, error: '', notFound: false, survey: null, options: null });
  const [saving, setSaving] = useState(false);
  const [pageGuard, setPageGuard] = useState({ dirty: false, message: '' });
  const draft = useSurveyForm(null);
  const base = childCode ? childPath(surveyId, childCode) : surveyPath(surveyId);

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
  const ready = !!(draft.form && savedForm);
  const marketsDirty = ready && partOf(draft.form, marketSettings) !== partOf(savedForm, marketSettings);
  const launchDirty = ready && partOf(draft.form, launchSettings) !== partOf(savedForm, launchSettings);

  const { bypass } = useUnsavedChanges(draft.dirty || pageGuard.dirty, {
    isAllowed: (path) => !pageGuard.dirty && ['setup', 'markets', 'schedule'].some((section) => path.startsWith(`${base}/${section}`)),
    onDiscard: () => {
      if (draft.dirty) draft.reset();
      setPageGuard({ dirty: false, message: '' });
    },
    message: pageGuard.dirty ? pageGuard.message : `You have unsaved changes in Setup / Markets${childCode ? ' / Schedule' : ''}. Leave without saving?`,
  });

  const onlyLaunchErrors = (code) => {
    const keys = Object.keys(draft.validation.children[code] || {});
    return isPanelCountry(code) && keys.length > 0 && keys.every((k) => LAUNCH_KEYS.includes(k));
  };

  const showErrors = () => {
    draft.revealAll();
    if (draft.setupErrorCount) navigate(`${base}/setup`);
    else {
      const failing = childCode || draft.form.children.find((c) => draft.validation.children[c.code])?.code;
      if (failing && onlyLaunchErrors(failing)) navigate(childPath(surveyId, failing, 'schedule'));
      else navigate(`${base}/markets${failing && !childCode ? `/${failing}` : ''}`);
    }
    // Once the page shows the errors, bring the first one into view.
    setTimeout(() => document.querySelector('.dx-content .is-invalid')?.scrollIntoView({ block: 'center' }), 100);
  };

  // Markets the PM adds to (or removes from) a project created from an order are mapped to that order.
  const syncOrder = async (saved) => {
    try {
      const markets = saved.children.map((c) => ({ code: c.code, n: c.clientQuota }));
      const synced = await biddingApi.syncProjectMarkets(saved.id, markets, currentUser.name);
      const tell = (codes, text) => codes?.length && toast('info', `${codes.map(countryName).join(', ')} ${text} order ${synced.projectId}.`, { timeout: 6000 });
      tell(synced?.added, 'also added to');
      tell(synced?.removed, 'also removed from');
    } catch (err) {
      toast('warning', `The project was saved, but its order could not be updated: ${err.message}`, { timeout: 8000 });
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
      await syncOrder(saved);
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
      message: `All unsaved edits in Setup${childCode ? ', Markets and Schedule' : ' and Markets'} will be reverted to the saved survey.`,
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
  const child = childCode ? survey.children.find((c) => c.code === childCode) || null : null;

  if (childCode && !child) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Surveys', to: SURVEYS_PATH }, { label: survey.projectName, to: surveyPath(survey.id) }, { label: 'Not found' }]} />
        <div className="card dx-inner-card">
          <div className="card-body text-center py-5">
            <h5>Child project not found</h5>
            <p className="text-muted">
              The {childCode} market may have been removed from {survey.projectName}.
            </p>
            <Link to={surveyPath(survey.id)} className="btn btn-primary rounded-pill px-3">
              Open {survey.projectName}
            </Link>
          </div>
        </div>
      </>
    );
  }

  const marketCount = draft.form ? draft.form.children.length : survey.children.length;
  const counts = child
    ? {
        markets: undefined,
        partners: survey.partners.filter((p) => partnerServesMarket(p, child.code)).length,
        tests: survey.testUsers.filter((u) => u.code === child.code).length,
        log: survey.changeLog.filter((e) => isChildLogEntry(survey, child, e)).length,
      }
    : { markets: marketCount, partners: survey.partners.length, tests: survey.testUsers.length, log: survey.changeLog.length };
  const launchErrors = Boolean(child) && onlyLaunchErrors(child.code);
  const marketErrors = draft.marketErrorCount > 0 && !launchErrors;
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
      count: counts.markets,
      dot: marketErrors ? 'danger' : marketsDirty ? 'warning' : null,
      dotTitle: marketErrors ? 'Needs attention' : 'Unsaved changes',
    },
    { to: 'partners', label: 'Partners', count: counts.partners },
    { to: 'testing', label: 'Testing', count: counts.tests },
    { to: 'fieldwork', label: 'Fieldwork' },
    { to: 'activity', label: 'Activity', count: counts.log },
  ];
  if (child) {
    const upcoming = survey.emailSchedules.filter((e) => e.code === child.code && emailScheduleStatus(e) === 'Scheduled').length;
    tabs.push({
      to: 'schedule',
      label: 'Schedule',
      count: upcoming || undefined,
      dot: launchErrors ? 'danger' : launchDirty ? 'warning' : null,
      dotTitle: launchErrors ? 'Needs attention' : 'Unsaved changes',
    });
  }

  const context = {
    survey,
    child,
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

  const header = child ? (
    <>
      <Breadcrumb
        items={[{ label: 'Surveys', to: SURVEYS_PATH }, { label: survey.projectName, to: surveyPath(survey.id) }, { label: childNameOf(survey, child) }]}
      />
      <div className="dx-title-wrap">
        <div className="dx-title-card dx-workspace-head">
          <div className="dx-workspace-title">
            <h4 className="dx-title">{childNameOf(survey, child)}</h4>
            <div className="dx-workspace-meta">
              {countryName(child.code)} ({child.code}) &middot; {isPanelCountry(child.code) ? 'DataXing panel market' : 'external market'} &middot;
              child of {survey.projectName} &middot; {projectIdOf(survey)} &middot; {survey.client} &middot; PM {survey.pmName}
            </div>
          </div>
          <div className="dx-workspace-actions">
            <StatusSelect survey={survey} child={child} onChanged={reload} label="Status" className="dx-head-status" />
            <button
              type="button"
              className="btn btn-light btn-sm"
              onClick={() => navigate(createSurveyPath({ cloneFrom: survey.id, market: child.id }))}
            >
              <Icon name="copy" size={16} className="mr-1" />
              Duplicate as new survey
            </button>
            <button type="button" className="btn btn-light btn-sm" onClick={() => exportAllUsers(survey, child, toast)}>
              <Icon name="download" size={16} className="mr-1" />
              Export Users
            </button>
          </div>
        </div>
      </div>
    </>
  ) : (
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
    </>
  );

  return (
    <>
      {header}
      <RouteTabs items={tabs} label="Survey sections" />
      <div className="dx-tab-panel">
        <Outlet context={context} />
      </div>
    </>
  );
}
