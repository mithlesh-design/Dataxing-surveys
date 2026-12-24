import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icons';
import Breadcrumb from '../../components/ui/Breadcrumb';
import PageTitle from '../../components/ui/PageTitle';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { useApp } from '../../context/AppContext';
import { CLIENTS } from '../../data/constants';
import { canEditBids } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { uuid } from '../../utils/ids';
import { biddingApi } from '../api/biddingApi';
import { saveFile } from '../api/fileStore';
import SalesCcField from '../components/SalesCcField';
import SegmentChecks from '../components/SegmentChecks';
import { BID_OWNERS, BIDS_INBOX, DEFAULT_SALES_CC, DEFAULT_SEGMENTS, DOCUMENT_ACCEPT, MAX_DOCUMENT_BYTES, MAX_DOCUMENTS, UNASSIGNED } from '../constants';
import { emailListError, formatBytes, isEmail } from '../format';
import { BIDDING_PATH, bidPath } from '../paths';

const BLANK = { client: '', contactName: '', contactEmail: '', cc: '', subject: '', segments: DEFAULT_SEGMENTS, assignedTo: '', body: '' };
const EXTENSIONS = DOCUMENT_ACCEPT.split(',');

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
  const [files, setFiles] = useState([]);
  const [duplicates, setDuplicates] = useState([]);
  const [threadTarget, setThreadTarget] = useState('');

  // Duplicate bid detection: an earlier bid from the same client (or email domain) with the same or a similar
  // subject. Checked as the client, the sender and the subject are typed.
  useEffect(() => {
    const query = { client: form.client.trim(), contactEmail: form.contactEmail.trim(), subject: form.subject.trim() };
    if (!query.subject || (!query.client && !isEmail(query.contactEmail))) {
      setDuplicates([]);
      return undefined;
    }
    let live = true;
    const timer = setTimeout(() => {
      biddingApi
        .findDuplicates(query)
        .then((list) => {
          if (!live) return;
          setDuplicates(list);
          setThreadTarget((t) => (list.some((d) => d.id === t) ? t : ''));
        })
        .catch(() => live && setDuplicates([]));
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [form.client, form.contactEmail, form.subject]);

  const errors = validate(form);
  const err = (k) => (serverError?.field === k ? serverError.message : showAll || touched[k] ? errors[k] : '');
  const dirty = JSON.stringify(form) !== JSON.stringify(BLANK) || files.length > 0;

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
      await Promise.all(files.map((f) => saveFile(f.id, f.file)));
      const attachments = files.map(({ file, ...a }) => a);
      if (threadTarget) {
        const target = duplicates.find((d) => d.id === threadTarget);
        const bid = await biddingApi.addToThread(threadTarget, { ...form, attachments }, currentUser.name);
        toast('success', `Added to the thread of ${target?.code || bid.code}: no new bid was created.`);
        bypass();
        navigate(bidPath(bid.id, 'email'));
        return;
      }
      const bid = await biddingApi.create({ ...form, attachments }, currentUser.name);
      toast('success', `Bid ${bid.code} created.`);
      bypass();
      navigate(bidPath(bid.id, 'email'));
    } catch (error) {
      setServerError({ message: error.message, field: error.field });
      setSubmitting(false);
    }
  };

  const pickFiles = (e) => {
    const picked = [...e.target.files];
    e.target.value = '';
    const ok = [];
    const rejected = [];
    picked.forEach((file) => {
      const ext = `.${file.name.split('.').pop().toLowerCase()}`;
      if (!EXTENSIONS.includes(ext)) rejected.push(`${file.name} (file type not supported)`);
      else if (file.size > MAX_DOCUMENT_BYTES) rejected.push(`${file.name} (over ${formatBytes(MAX_DOCUMENT_BYTES)})`);
      else ok.push({ id: uuid(), name: file.name, size: file.size, mime: file.type, file });
    });
    const room = MAX_DOCUMENTS - files.length;
    if (ok.length > room) rejected.push(`${ok.length - room} file${ok.length - room === 1 ? '' : 's'} over the limit of ${MAX_DOCUMENTS}`);
    if (rejected.length) toast('warning', `Not attached: ${rejected.join(', ')}.`, { timeout: 7000 });
    setFiles((list) => [...list, ...ok.slice(0, Math.max(0, room))]);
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
                <Field label="Client attachments" hint={`Up to ${MAX_DOCUMENTS} files of ${formatBytes(MAX_DOCUMENT_BYTES)} each. They go to the PM with the order.`} htmlFor="bc-files">
                  <div>
                    <label className="btn btn-outline-secondary btn-sm mb-1" htmlFor="bc-files">
                      <Icon name="attachFile" size={16} className="mr-1" />
                      Attach files
                    </label>
                    <input id="bc-files" type="file" multiple accept={DOCUMENT_ACCEPT} className="d-none" onChange={pickFiles} disabled={submitting || files.length >= MAX_DOCUMENTS} />
                    {files.length ? (
                      <ul className="list-unstyled mb-0 dx-create-files">
                        {files.map((f) => (
                          <li key={f.id} className="d-flex align-items-center">
                            <Icon name="attachFile" size={14} className="mr-1 text-muted" />
                            <span className="text-truncate">{f.name}</span>
                            <small className="text-muted ml-2 text-nowrap">{formatBytes(f.size)}</small>
                            <button
                              type="button"
                              className="close ml-2"
                              onClick={() => setFiles((list) => list.filter((x) => x.id !== f.id))}
                              disabled={submitting}
                              aria-label={`Remove ${f.name}`}
                            >
                              <span aria-hidden="true">&times;</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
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
                {duplicates.length ? (
                  <div className="alert alert-warning small dx-dup-alert" role="status">
                    <strong>Possible duplicate.</strong> {duplicates.length === 1 ? 'This looks like an existing bid' : 'This looks like existing bids'} from the same client
                    with the same or a similar subject. Add it to that bid&rsquo;s thread instead of creating a new bid, so it stays one DXQ.
                    <div className="mt-2" role="radiogroup" aria-label="Where this email goes">
                      <div className="dx-radio">
                        <input id="bc-new" type="radio" name="bc-target" checked={!threadTarget} onChange={() => setThreadTarget('')} disabled={submitting} />
                        <label htmlFor="bc-new">Create a new bid (it is a different request)</label>
                      </div>
                      {duplicates.map((d) => (
                        <div className="dx-radio" key={d.id}>
                          <input id={`bc-dup-${d.id}`} type="radio" name="bc-target" checked={threadTarget === d.id} onChange={() => setThreadTarget(d.id)} disabled={submitting} />
                          <label htmlFor={`bc-dup-${d.id}`}>
                            Add to the thread of{' '}
                            <Link to={bidPath(d.id, 'email')} target="_blank" rel="noreferrer">
                              {d.code}
                            </Link>
                            <span className="d-block text-muted">
                              {d.subject} · {d.status} · received {formatDateTime(d.receivedAt)}
                              {d.sameSubject ? ' · same subject' : ''}
                              {d.sameContact ? ' · same sender' : ''}
                            </span>
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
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
                {threadTarget ? `Add to ${duplicates.find((d) => d.id === threadTarget)?.code || 'the thread'}` : 'Create bid'}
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
