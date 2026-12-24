import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import PageTitle from '../../components/ui/PageTitle';
import Stepper from '../../components/ui/Stepper';
import { ButtonSpinner, ErrorState, Spinner } from '../../components/ui/States';
import ProjectSetupForm from '../../components/surveys/form/ProjectSetupForm';
import MarketsEditor from '../../components/surveys/MarketsEditor';
import { clonePrefill, emptyForm, toPayload } from '../../components/surveys/form/formState';
import useSurveyForm from '../../hooks/useSurveyForm';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { childNameOf, projectIdOf, surveyApi } from '../../api/surveyApi';
import { PROJECT_ID_PREFIX, countryName, isPanelCountry } from '../../data/constants';
import { useApp } from '../../context/AppContext';
import { formatDate } from '../../utils/format';
import { SURVEYS_PATH, surveyPath } from '../../utils/routes';
import { biddingApi } from '../../bidding/api/biddingApi';
import { orderPath } from '../../orders/paths';
import { orderSurveyValues, projectPrefill } from '../../orders/projectPrefill';

const STEPS = [
  { key: 'setup', label: 'Project Setup' },
  { key: 'markets', label: 'Markets' },
  { key: 'review', label: 'Review & Create' },
];

const preScreenLabel = (c) => {
  if (c.preScreen) return `${c.preScreenQuestionIds.length} question(s)`;
  return isPanelCountry(c.code) ? 'Set on Schedule' : 'No';
};

function Review({ form, onEdit }) {
  const quota = form.children.reduce((n, c) => n + (Number(c.clientQuota) || 0), 0);
  const rows = [
    ['Project Name', form.projectName],
    ['Project ID', `${PROJECT_ID_PREFIX}${form.projectNumber}`],
    ['Client', form.client],
    ['PM Name', form.pmName],
    ['Description', form.description],
    ['Initial status', form.status],
    ['IR', form.clientIr],
    ['Survey Length', `${form.surveyLength} min`],
    ['Speeder Limit', `${form.speederLimit} min`],
    ['Field dates', `${formatDate(form.startDate)} – ${formatDate(form.endDate)}`],
    ['Cost Per Interview', `${form.currency.toUpperCase()}${form.costPerInterview}`],
    ['Survey URL Identifier', form.surveyUrlIdentifier],
    ['Devices', Object.entries(form.devices).filter(([, v]) => v).map(([k]) => k).join(', ')],
    ['Validation', [form.validateStartEndIp && 'Start-End IP', form.validateCountry && 'Country'].filter(Boolean).join(', ') || 'None'],
    ['Exclude Survey Completes', form.excludeSurveys.join(', ') || '—'],
  ];
  return (
    <>
      <div className="card dx-inner-card mb-3">
        <div className="card-body">
          <div className="d-flex justify-content-between mb-2">
            <h6 className="dx-section-title mb-0">Project</h6>
            <button type="button" className="btn btn-link btn-sm p-0" onClick={() => onEdit('setup')}>
              Edit
            </button>
          </div>
          <div className="row dx-info-grid">
            {rows.map(([k, v]) => (
              <div className="col-md-6" key={k}>
                <p className="mb-2 text-break">
                  <strong>{k}:</strong> {v || '—'}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="card dx-inner-card mb-3">
        <div className="card-body">
          <div className="d-flex justify-content-between mb-2">
            <h6 className="dx-section-title mb-0">
              Markets ({form.children.length}) &middot; total quota {quota}
            </h6>
            <button type="button" className="btn btn-link btn-sm p-0" onClick={() => onEdit('markets')}>
              Edit
            </button>
          </div>
          <div className="table-responsive">
            <table className="table table-sm table-bordered dx-table mb-0">
              <thead>
                <tr>
                  <th>Market</th>
                  <th>Child project</th>
                  <th>Quota</th>
                  <th>Survey links</th>
                  <th>Pre-screen</th>
                </tr>
              </thead>
              <tbody>
                {form.children.map((c) => (
                  <tr key={c.code}>
                    <td>
                      <strong>{c.code}</strong> {countryName(c.code)}
                    </td>
                    <td>{childNameOf(form, c)}</td>
                    <td>{c.clientQuota}</td>
                    <td>{c.useUniqueLinks ? `${c.liveLinks.length} unique live link(s)` : 'Test + Live URL'}</td>
                    <td>{preScreenLabel(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="alert alert-info">
        Partners are added after the survey is created, from the survey&apos;s <strong>Partners</strong> tab. The readiness checklist on the
        Overview will guide you through testing and going live. Panel launch settings (SMS/WhatsApp, points, Send Survey) are on each panel
        market&apos;s <strong>Schedule</strong> page.
      </div>
    </>
  );
}

// Full-page Create Survey (also handles Group Clone `?clone=<id>`, Duplicate market `?clone=<id>&market=<childId>`
// and Create Project from an order `?order=<DXD Order ID>`, which prefills the form from the order and links the
// new survey back to it).
export default function SurveyCreatePage() {
  const [search] = useSearchParams();
  const cloneId = search.get('clone');
  const marketId = search.get('market');
  const orderKey = cloneId ? null : search.get('order');
  const navigate = useNavigate();
  const { toast, currentUser } = useApp();
  const f = useSurveyForm(null);
  const [load, setLoad] = useState({ loading: true, error: '', options: null, source: null, order: null });
  const [step, setStep] = useState('setup');
  const [market, setMarket] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoad((l) => ({ ...l, loading: true, error: '' }));
    try {
      const [options, source, order] = await Promise.all([
        surveyApi.options(),
        cloneId ? surveyApi.get(cloneId) : Promise.resolve(null),
        orderKey ? biddingApi.getOrder(orderKey) : Promise.resolve(null),
      ]);
      let initial = emptyForm();
      if (source) initial = clonePrefill(source, marketId);
      else if (order) initial = projectPrefill(order);
      // A client that came in through Bidding may not be in the client list yet.
      const clients = order && order.client && !options.clients.includes(order.client) ? [...options.clients, order.client] : options.clients;
      f.reset(initial);
      setMarket(initial.children[0]?.code || null);
      setStep('setup');
      setLoad({ loading: false, error: '', options: { ...options, clients }, source, order });
    } catch (err) {
      setLoad((l) => ({ ...l, loading: false, error: err.message }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloneId, marketId, orderKey]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const { bypass } = useUnsavedChanges(f.dirty && !submitting, {
    message: 'This survey has not been created yet. Leave and lose what you entered?',
  });

  const goTo = (key) => {
    setStep(key);
    window.scrollTo({ top: 0 });
  };

  const firstFailingMarket = () => f.form.children.find((c) => f.validation.children[c.code])?.code;

  const next = () => {
    if (step === 'setup') {
      if (f.setupErrorCount) {
        f.revealAll();
        setTimeout(() => document.querySelector('.is-invalid, .invalid-feedback')?.scrollIntoView({ block: 'center' }), 30);
        return;
      }
      goTo('markets');
    } else if (step === 'markets') {
      if (f.marketErrorCount) {
        f.revealAll();
        const failing = firstFailingMarket();
        if (failing) setMarket(failing);
        return;
      }
      goTo('review');
    }
  };

  const back = () => goTo(step === 'review' ? 'markets' : 'setup');

  const create = async () => {
    if (f.validation.count) {
      f.revealAll();
      goTo(f.setupErrorCount ? 'setup' : 'markets');
      return;
    }
    setSubmitting(true);
    f.setServerError(null);
    try {
      // An order has one project: check again in case it was created meanwhile.
      if (load.order) {
        const latest = await biddingApi.getOrder(load.order.id);
        if (latest.project || latest.bidClosed) {
          setLoad((l) => ({ ...l, order: latest }));
          setSubmitting(false);
          return;
        }
      }
      const saved = await surveyApi.create(toPayload(f.form), currentUser.name);
      bypass();
      if (load.order) {
        try {
          await biddingApi.linkOrderProject(
            load.order.id,
            {
              surveyId: saved.id,
              projectId: projectIdOf(saved),
              projectName: saved.projectName,
              markets: saved.children.map((c) => ({ code: c.code, n: c.clientQuota })),
            },
            currentUser.name,
          );
        } catch (linkErr) {
          toast('warning', `${projectIdOf(saved)} was created, but order ${load.order.projectId} could not be updated: ${linkErr.message}`, { timeout: 8000 });
        }
      }
      toast('success', `${saved.projectName} (${projectIdOf(saved)}) created. Next: add partners and run a test in each market.`, { timeout: 6000 });
      navigate(surveyPath(saved.id, 'overview'));
    } catch (err) {
      f.setServerError({ message: err.message, field: err.field });
      f.revealAll();
      goTo(err.field === 'countries' ? 'markets' : err.field ? 'setup' : step);
      toast('error', 'Survey was not created.');
      setSubmitting(false);
    }
  };

  const source = load.source;
  const order = load.order;
  const orderValues = order ? orderSurveyValues(order) : null;
  const cancelTo = order ? orderPath(order.projectId) : SURVEYS_PATH;
  const cloneLabel = source
    ? marketId
      ? `Duplicating market ${source.children.find((c) => c.id === marketId)?.code || ''} of ${source.projectName}`
      : `Group clone of ${source.projectName} (${source.children.length} market${source.children.length === 1 ? '' : 's'})`
    : '';

  const steps = STEPS.map((s) => ({
    ...s,
    errors: f.showAll ? (s.key === 'setup' ? f.setupErrorCount : s.key === 'markets' ? f.marketErrorCount : 0) : 0,
  }));

  return (
    <>
      <Breadcrumb
        items={
          order
            ? [{ label: 'Orders', to: orderPath(order.projectId) }, { label: `Create project from ${order.projectId}` }]
            : [{ label: 'Surveys', to: SURVEYS_PATH }, { label: source ? 'Clone survey' : 'Create survey' }]
        }
      />
      <PageTitle title={source ? 'Clone Survey' : order ? `Create Project · ${order.projectId}` : 'Create Survey'} />

      {load.loading ? <Spinner className="py-5" label="Loading form" /> : null}
      {load.error ? <ErrorState message={load.error} onRetry={fetchAll} /> : null}

      {!load.loading && !load.error && order?.project ? (
        <div className="card dx-inner-card">
          <div className="card-body text-center py-5">
            <h5>The project was already created</h5>
            <p className="text-muted">
              Order {order.projectId} already has project <strong>{order.project.projectId}</strong> ({order.project.projectName}). An order has one
              project.
            </p>
            <Link to={surveyPath(order.project.surveyId, 'overview')} className="btn btn-primary rounded-pill px-3 mr-2">
              Open project
            </Link>
            <Link to={orderPath(order.projectId)} className="btn btn-outline-secondary rounded-pill px-3">
              Back to order
            </Link>
          </div>
        </div>
      ) : null}

      {!load.loading && !load.error && order?.bidClosed && !order.project ? (
        <div className="card dx-inner-card">
          <div className="card-body text-center py-5">
            <h5>No project can be created from this order</h5>
            <p className="text-muted">
              Bid <strong>{order.bidCode}</strong> of order {order.projectId} was marked Bid Lost / Rejected / Passed, so its workflow has stopped.
            </p>
            <Link to={orderPath(order.projectId)} className="btn btn-outline-secondary rounded-pill px-3">
              Back to order
            </Link>
          </div>
        </div>
      ) : null}

      {!load.loading && !load.error && f.form && !order?.project && !order?.bidClosed ? (
        <>
          {cloneLabel ? (
            <div className="alert alert-info">
              {cloneLabel}. Enter a new <strong>Project ID</strong> &mdash; everything else is pre-filled and can be changed. New markets start in Test.
            </div>
          ) : null}
          {order ? (
            <div className="alert alert-info">
              Prefilled from order <strong>{order.projectId}</strong> ({order.client}
              {order.pmName ? `, PM ${order.pmName}` : ''}): Project ID, PM name, client, IR, LOI, CPI, currency and markets, with each market&apos;s
              N as its client quota. Every field can be changed.
              {orderValues?.blended ? ' The order has different IR / CPI / LOI across its target groups or markets: IR and CPI are N-weighted averages and LOI is the longest; check them.' : ''}
            </div>
          ) : null}
          {f.serverError ? (
            <div className="alert alert-danger" role="alert">
              {f.serverError.message}
            </div>
          ) : null}

          <Stepper steps={steps} active={step} onSelect={goTo} />

          <div className="dx-step-panel">
            {step === 'setup' ? (
              <div className="card dx-inner-card">
                <div className="card-body">
                  <ProjectSetupForm f={f} options={load.options} showStatus />
                </div>
              </div>
            ) : null}
            {step === 'markets' ? (
              <MarketsEditor f={f} options={load.options} selected={market} onSelect={setMarket} newMarketStatus={f.form.status} />
            ) : null}
            {step === 'review' ? (
              <>
                {f.validation.count ? (
                  <div className="alert alert-warning">
                    {f.validation.count} field{f.validation.count === 1 ? '' : 's'} still need attention
                    {f.setupErrorCount ? (
                      <>
                        {' '}&middot;{' '}
                        <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => goTo('setup')}>
                          Project Setup ({f.setupErrorCount})
                        </button>
                      </>
                    ) : null}
                    {f.marketErrorCount ? (
                      <>
                        {' '}&middot;{' '}
                        <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => goTo('markets')}>
                          Markets ({f.marketErrorCount})
                        </button>
                      </>
                    ) : null}
                  </div>
                ) : null}
                <Review form={f.form} onEdit={goTo} />
              </>
            ) : null}
          </div>

          <div className="dx-step-nav">
            <Link to={cancelTo} className="btn btn-link">
              Cancel
            </Link>
            <div>
              {step !== 'setup' ? (
                <button type="button" className="btn btn-light mr-2" onClick={back} disabled={submitting}>
                  &larr; Back
                </button>
              ) : null}
              {step !== 'review' ? (
                <button type="button" className="btn btn-primary rounded-pill px-4" onClick={next}>
                  Next &rarr;
                </button>
              ) : (
                <button type="button" className="btn btn-success rounded-pill px-4" onClick={create} disabled={submitting || f.validation.count > 0}>
                  {submitting ? <ButtonSpinner /> : null}
                  {submitting ? 'Creating…' : 'Create survey'}
                </button>
              )}
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
