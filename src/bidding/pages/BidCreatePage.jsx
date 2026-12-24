import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import PageTitle from '../../components/ui/PageTitle';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { useApp } from '../../context/AppContext';
import { CLIENTS } from '../../data/constants';
import { canEditBids } from '../../data/users';
import { biddingApi } from '../api/biddingApi';
import SalesCcField from '../components/SalesCcField';
import SegmentChecks from '../components/SegmentChecks';
import { BID_OWNERS, BIDS_INBOX, DEFAULT_SALES_CC, DEFAULT_SEGMENTS, UNASSIGNED } from '../constants';
import { emailListError, isEmail } from '../format';
import { BIDDING_PATH, bidPath } from '../paths';

const BLANK = { client: '', contactName: '', contactEmail: '', cc: '', subject: '', segments: DEFAULT_SEGMENTS, assignedTo: '', body: '' };

const validate = (f) => {
  const e = {};
  if (!f.client.trim()) e.client = 'Client is required.';
  if (!f.contactEmail.trim()) e.contactEmail = 'Sender email is required.';
  else if (!isEmail(f.contactEmail)) e.contactEmail = 'Enter a valid email address.';
  const cc = emailListError(f.cc);
  if (cc) e.cc = cc;
  if (!f.subject.trim()) e.subject = 'Subject is required.';
  if (!f.body.trim()) e.body = 'Paste the client brief.';
  if (!f.segments.length) e.segments = 'Choose at least one segment.';
  return e;
};

// Full-page "Create Bid": logs a bid that did not come through the inbox sync (e.g. a phone or chat request).
export default function BidCreatePage() {
  const navigate = useNavigate();
  const { toast, currentUser } = useApp();
  const [form, setForm] = useState(BLANK);
  const [touched, setTouched] = useState({});
  const [showAll, setShowAll] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState(null);

  const errors = validate(form);
  const err = (k) => (serverError?.field === k ? serverError.message : showAll || touched[k] ? errors[k] : '');
  const dirty = JSON.stringify(form) !== JSON.stringify(BLANK);

  const { bypass } = useUnsavedChanges(dirty && !submitting, {
    message: 'This bid has not been created yet. Leave and lose what you entered?',
  });

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setServerError(null);
  };
  const touch = (k) => setTouched((t) => ({ ...t, [k]: true }));
  const text = (k, extra = {}) => ({
    id: `bc-${k}`,
    className: `form-control ${err(k) ? 'is-invalid' : ''}`,
    value: form[k],
    onChange: (e) => set(k, e.target.value),
    onBlur: () => touch(k),
    ...extra,
  });

  const submit = async (e) => {
    e.preventDefault();
    if (Object.keys(errors).length) {
      setShowAll(true);
      return;
    }
    setSubmitting(true);
    setServerError(null);
    try {
      const bid = await biddingApi.create(form, currentUser.name);
      toast('success', `Bid ${bid.code} created.`);
      bypass();
      navigate(bidPath(bid.id, 'email'));
    } catch (error) {
      setServerError({ message: error.message, field: error.field });
      setSubmitting(false);
    }
  };

  if (!canEditBids(currentUser)) return <Navigate to={BIDDING_PATH} replace />;

  return (
    <>
      <Breadcrumb items={[{ label: 'Bidding', to: BIDDING_PATH }, { label: 'Create bid' }]} />
      <PageTitle title="Create Bid" />
      <div className="card dx-inner-card">
        <div className="card-body">
          <p className="text-muted small">
            Use this for bid requests that did not arrive by email. Emails sent to {BIDS_INBOX} come in with <strong>Sync Emails</strong> on
            the Bids Q.
          </p>
          <form onSubmit={submit} noValidate>
            {serverError && !serverError.field ? (
              <div className="alert alert-danger" role="alert">
                {serverError.message}
              </div>
            ) : null}
            <div className="row">
              <div className="col-lg-7">
                <Field label="Client" required htmlFor="bc-client" error={err('client')}>
                  <input {...text('client', { list: 'bc-clients', placeholder: 'Client company', autoComplete: 'off' })} />
                  <datalist id="bc-clients">
                    {CLIENTS.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </Field>
                <div className="form-row">
                  <div className="col-md-6">
                    <Field label="Contact name" htmlFor="bc-contactName">
                      <input {...text('contactName', { placeholder: 'e.g. Rachel Adams' })} />
                    </Field>
                  </div>
                  <div className="col-md-6">
                    <Field label="Sender email" required htmlFor="bc-contactEmail" error={err('contactEmail')}>
                      <input {...text('contactEmail', { type: 'email', placeholder: 'name@client.com' })} />
                    </Field>
                  </div>
                </div>
                <Field label="CC" hint={`${DEFAULT_SALES_CC} (DataXing Sales) is always copied`} htmlFor="bc-cc" error={err('cc')}>
                  <SalesCcField
                    id="bc-cc"
                    to={form.contactEmail}
                    value={form.cc}
                    onChange={(v) => set('cc', v)}
                    onBlur={() => touch('cc')}
                    invalid={Boolean(err('cc'))}
                  />
                </Field>
                <Field label="Subject" required htmlFor="bc-subject" error={err('subject')}>
                  <input {...text('subject', { placeholder: 'e.g. RFQ: US grocery shoppers, N=500, LOI 15' })} />
                </Field>
                <Field label="Client brief" required hint="Paste the request: audience, N, LOI, IR, markets, timing" htmlFor="bc-body" error={err('body')}>
                  <textarea {...text('body', { rows: 10 })} />
                </Field>
              </div>
              <div className="col-lg-5 mt-3 mt-lg-0">
                <Field label="Segment" required hint="Choose one or more: each gets its own target group in Specs" error={errors.segments}>
                  <SegmentChecks id="bc-segment" value={form.segments} onChange={(v) => set('segments', v)} />
                </Field>
                <Field label="Assigned To" htmlFor="bc-owner">
                  <select
                    id="bc-owner"
                    className="form-control"
                    value={form.assignedTo || UNASSIGNED}
                    onChange={(e) => set('assignedTo', e.target.value === UNASSIGNED ? '' : e.target.value)}
                  >
                    {BID_OWNERS.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                    <option value={UNASSIGNED}>Unassigned</option>
                  </select>
                </Field>
                <div className="alert alert-light border small mb-0">
                  The bid starts as <strong>Bid In Progress</strong> with the current time as its received time. Configure specs and reply from
                  its workspace.
                </div>
              </div>
            </div>
            <hr />
            <div className="d-flex align-items-center flex-wrap">
              <button type="submit" className="btn btn-primary rounded-pill px-3 mr-2" disabled={submitting}>
                {submitting ? <ButtonSpinner /> : null}
                Create bid
              </button>
              <button type="button" className="btn btn-outline-secondary mr-2" onClick={() => navigate(BIDDING_PATH)} disabled={submitting}>
                Cancel
              </button>
              {showAll && Object.keys(errors).length ? <small className="text-danger ml-3">Fix the highlighted fields to continue.</small> : null}
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
