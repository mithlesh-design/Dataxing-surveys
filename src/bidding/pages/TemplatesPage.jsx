import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../../components/Icons';
import PageTitle from '../../components/ui/PageTitle';
import { ButtonSpinner, ErrorState, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { SALES_READ_ONLY, canEditBids } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import BiddingNav from '../components/BiddingNav';
import EmailFrame from '../components/EmailFrame';
import TemplateMessage, { hasTemplateErrors } from '../components/TemplateMessage';
import { BIDS_INBOX, BIDS_INBOX_NAME, PASS_REASONS, PM_INBOX } from '../constants';
import { bullets, buildEmailContent, escapeHtml, para, signatureHtml } from '../quoteEmail';
import { PLACEHOLDERS, STANDARD_TEMPLATES, fill, passReasonErrors, standardTemplate } from '../templates';

const SAMPLES = Object.fromEntries(Object.entries(PLACEHOLDERS).map(([k, p]) => [k, p.sample]));
const ORDER_MAIL_FIELDS = ['DXQ', 'DXD', 'Client Name', 'N', 'CPI', 'Expected Revenue', 'IR', 'GM', 'LOI', 'Market', 'Project Type', 'SR'];

// The saved wording of template `key` in `settings`, or the standard wording.
const sectionsIn = (settings, key) => {
  const std = standardTemplate(key);
  const saved = settings?.templates?.[key]?.sections;
  return Object.fromEntries(std.sections.map((s) => [s.key, Array.isArray(saved?.[s.key]) ? saved[s.key] : s.lines]));
};

// A sample of the email in its standard format, with the placeholders filled with examples.
const previewHtml = (key, sections, sender) => {
  const std = standardTemplate(key);
  const lines = (k) => (sections[k] || []).map((l) => fill(l, SAMPLES).trim()).filter(Boolean);
  const parts = [para(std.greeting === 'team' ? 'Hi Team,' : 'Hi Alex,')];
  if (key === 'quote') {
    lines('intro').forEach((l) => parts.push(para(escapeHtml(l))));
    parts.push(
      '<div style="border:1px dashed #9aa3b5;padding:12px;margin:0 0 12px;color:#5b6478;font-family:Calibri,Arial,sans-serif;font-size:11pt;text-align:center">The estimates table (target groups, markets, N, CPI and costs) is added here from the Specs.</div>',
    );
    parts.push(bullets(lines('notes').map(escapeHtml)));
    lines('closing').forEach((l) => parts.push(para(escapeHtml(l))));
  } else {
    lines('body').forEach((l) => parts.push(para(escapeHtml(l))));
  }
  parts.push(signatureHtml(sender, BIDS_INBOX_NAME, BIDS_INBOX));
  parts.push(para('<span style="color:#888">— The email trail of the bid’s thread follows here. —</span>'));
  return buildEmailContent(parts.join(''), 'Preview').html;
};

/**
 * Email templates (point 17 and Template_DX): the wording of each standard email can be customised; the format
 * (greeting, quote table, signature, email trail) and the placeholders it needs stay. Also the pass reasons and
 * their email phrases, and the internal Order Mail format.
 */
export default function TemplatesPage() {
  const { currentUser, toast, confirm } = useApp();
  const canEdit = canEditBids(currentUser);
  const [state, setState] = useState({ loading: true, error: '', settings: null });
  const [key, setKey] = useState(STANDARD_TEMPLATES[0].key);
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [editorVersion, setEditorVersion] = useState(0);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      setState({ loading: false, error: '', settings: await biddingApi.templateSettings() });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const std = standardTemplate(key);
  const saved = state.settings?.templates?.[key];
  const current = useMemo(() => (state.settings && std ? sectionsIn(state.settings, key) : null), [state.settings, key, std]);
  const shown = draft || current;
  const dirty = Boolean(draft) && JSON.stringify(draft) !== JSON.stringify(current);

  const pick = async (next) => {
    if (next === key) return;
    if (dirty && !(await confirm({ title: 'Discard changes?', message: `Your changes to ${std?.name || 'this template'} are not saved.`, confirmText: 'Discard', variant: 'danger' }))) return;
    setKey(next);
    setDraft(null);
    setErrors({});
    setEditorVersion((v) => v + 1);
  };

  const save = async () => {
    setBusy('save');
    try {
      const settings = await biddingApi.saveTemplate(key, draft, currentUser.name);
      setState((s) => ({ ...s, settings }));
      setDraft(null);
      setEditorVersion((v) => v + 1);
      toast('success', `${std.name} saved. New emails use this wording.`);
    } catch (err) {
      toast('error', `Not saved: ${err.message}`);
    } finally {
      setBusy('');
    }
  };

  const reset = async () => {
    if (!(await confirm({ title: 'Reset to standard?', message: `Go back to the standard wording of ${std.name}? Your customised wording is removed.`, confirmText: 'Reset' }))) return;
    setBusy('reset');
    try {
      const settings = await biddingApi.resetTemplate(key, currentUser.name);
      setState((s) => ({ ...s, settings }));
      setDraft(null);
      setErrors({});
      setEditorVersion((v) => v + 1);
      toast('success', `${std.name} is back to the standard wording.`);
    } catch (err) {
      toast('error', `Not reset: ${err.message}`);
    } finally {
      setBusy('');
    }
  };

  const discard = () => {
    setDraft(null);
    setErrors({});
    setEditorVersion((v) => v + 1);
  };

  return (
    <>
      <PageTitle title="Bidding" />
      <BiddingNav />
      {state.error ? (
        <ErrorState message={state.error} onRetry={load} />
      ) : state.loading || !state.settings ? (
        <Spinner className="py-5" label="Loading the templates" />
      ) : (
        <>
          <div className="row">
            <div className="col-lg-3 mb-3">
              <div className="card dx-inner-card">
                <div className="card-body p-2">
                  <h6 className="dx-section-title px-2 pt-1">Email templates</h6>
                  <div className="list-group list-group-flush dx-tpl-list" role="tablist" aria-label="Templates">
                    {STANDARD_TEMPLATES.map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        role="tab"
                        aria-selected={t.key === key}
                        className={`list-group-item list-group-item-action ${t.key === key ? 'active' : ''}`}
                        onClick={() => pick(t.key)}
                      >
                        <span className="d-block font-weight-bold">{t.name}</span>
                        <small>{state.settings.templates?.[t.key] ? 'Customised' : 'Standard wording'}</small>
                      </button>
                    ))}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={key === 'orderMail'}
                      className={`list-group-item list-group-item-action ${key === 'orderMail' ? 'active' : ''}`}
                      onClick={() => pick('orderMail')}
                    >
                      <span className="d-block font-weight-bold">Order Mail (internal)</span>
                      <small>Fixed format</small>
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div className="col-lg-9 mb-3">
              {key === 'orderMail' ? (
                <OrderMailFormat />
              ) : (
                <div className="card dx-inner-card">
                  <div className="card-body">
                    <div className="d-flex align-items-start justify-content-between flex-wrap mb-2">
                      <div className="mr-2" style={{ flex: '1 1 320px' }}>
                        <h6 className="dx-section-title mb-0">{std.name}</h6>
                        <small className="text-muted d-block">{std.usedFor}</small>
                        <small className="text-muted d-block">
                          {saved ? `Customised by ${saved.updatedBy} on ${formatDateTime(saved.updatedAt)}.` : 'Standard wording (Template_DX).'} The greeting (
                          {std.greeting === 'team' ? '“Hi Team,”' : '“Hi <client first name>,”'}),{key === 'quote' ? ' the estimates table,' : ''} the signature and the email
                          trail are added by the system. Each email can still be edited before it is sent.
                        </small>
                      </div>
                      {canEdit ? (
                        <div className="text-nowrap">
                          {saved ? (
                            <button type="button" className="btn btn-outline-secondary btn-sm mr-2" onClick={reset} disabled={Boolean(busy)}>
                              {busy === 'reset' ? <ButtonSpinner /> : null}
                              Reset to standard
                            </button>
                          ) : null}
                          {dirty ? (
                            <button type="button" className="btn btn-light btn-sm mr-2" onClick={discard} disabled={Boolean(busy)}>
                              Discard
                            </button>
                          ) : null}
                          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={!dirty || hasTemplateErrors(errors) || Boolean(busy)}>
                            {busy === 'save' ? <ButtonSpinner /> : null}
                            Save Template
                          </button>
                        </div>
                      ) : null}
                    </div>
                    {canEdit ? null : <div className="alert alert-light small py-2">{SALES_READ_ONLY}</div>}
                    <div className="row">
                      <div className="col-xl-6 mb-3">
                        <TemplateMessage
                          key={`${key}-${editorVersion}`}
                          templateKey={key}
                          initial={current}
                          idPrefix={`tpl-${key}`}
                          rows={key === 'quote' ? 4 : 8}
                          disabled={!canEdit || Boolean(busy)}
                          onChange={(sections, errs) => {
                            setDraft(sections);
                            setErrors(errs);
                          }}
                        />
                      </div>
                      <div className="col-xl-6">
                        <div className="dx-mini-label mb-1">Preview, with example values</div>
                        <div className="dx-bid-preview">
                          <EmailFrame html={previewHtml(key, shown, currentUser.name)} title={`${std.name} preview`} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
          <PassReasonsCard settings={state.settings} canEdit={canEdit} onSaved={(settings) => setState((s) => ({ ...s, settings }))} />
        </>
      )}
    </>
  );
}

// The internal Order Mail sent to the PM team when an order is raised: a fixed format (Template_DX).
function OrderMailFormat() {
  return (
    <div className="card dx-inner-card">
      <div className="card-body">
        <h6 className="dx-section-title mb-0">Order Mail (internal)</h6>
        <small className="text-muted d-block mb-3">
          Sent to {PM_INBOX} when an order is raised, with every value filled in from the order. It is an internal mail in a fixed format, so it is not edited
          here. It is shown on the order under History (View mail).
        </small>
        <dl className="dx-tpl-fixed">
          <dt>Subject</dt>
          <dd>
            <code>&lt;Internal&gt;[New Order] - DXQ-XXXXX</code>
          </dd>
          <dt>Body</dt>
          <dd>
            Hi Team,
            <br />
            Please find the DXD number generated as per below details:
            <ul className="mb-0 mt-1">
              {ORDER_MAIL_FIELDS.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </dd>
        </dl>
      </div>
    </div>
  );
}

// The reasons offered when a bid is passed / rejected, with the words that complete "...due to <phrase>".
function PassReasonsCard({ settings, canEdit, onSaved }) {
  const { currentUser, toast } = useApp();
  const savedList = settings.passReasons?.length ? settings.passReasons : PASS_REASONS;
  const [list, setList] = useState(savedList);
  const [saving, setSaving] = useState(false);
  useEffect(() => setList(savedList), [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const error = passReasonErrors(list.map((r) => ({ label: r.label.trim(), phrase: r.phrase.trim() })));
  const dirty = JSON.stringify(list) !== JSON.stringify(savedList);
  const set = (i, field) => (e) => setList((l) => l.map((r, j) => (j === i ? { ...r, [field]: e.target.value } : r)));

  const save = async (next = list) => {
    setSaving(true);
    try {
      onSaved(await biddingApi.savePassReasons(next, currentUser.name));
      toast('success', 'Pass reasons saved.');
    } catch (err) {
      toast('error', `Not saved: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card dx-inner-card mb-3">
      <div className="card-body">
        <div className="d-flex align-items-start justify-content-between flex-wrap mb-2">
          <div className="mr-2" style={{ flex: '1 1 320px' }}>
            <h6 className="dx-section-title mb-0">Pass reasons</h6>
            <small className="text-muted">
              Offered when a bid is marked Passed / Rejected. The email phrase completes “…unable to offer meaningful support for this project due to [phrase].” A
              custom reason can always be typed when closing a bid.
            </small>
          </div>
          {canEdit ? (
            <div className="text-nowrap">
              <button type="button" className="btn btn-outline-secondary btn-sm mr-2" onClick={() => save(PASS_REASONS)} disabled={saving}>
                Reset to standard
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => save()} disabled={!dirty || Boolean(error) || saving}>
                {saving ? <ButtonSpinner /> : null}
                Save Reasons
              </button>
            </div>
          ) : null}
        </div>
        <div className="table-responsive">
          <table className="table table-sm table-bordered dx-table mb-2 dx-pass-table">
            <thead>
              <tr>
                <th scope="col" style={{ width: '32%' }}>
                  Reason
                </th>
                <th scope="col">Email phrase (…due to)</th>
                {canEdit ? (
                  <th scope="col" style={{ width: 48 }}>
                    <span className="sr-only">Remove</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={i}>
                  <td>
                    <input className="form-control form-control-sm" value={r.label} onChange={set(i, 'label')} disabled={!canEdit || saving} maxLength={40} aria-label={`Reason ${i + 1}`} />
                  </td>
                  <td>
                    <input className="form-control form-control-sm" value={r.phrase} onChange={set(i, 'phrase')} disabled={!canEdit || saving} maxLength={120} aria-label={`Email phrase for reason ${i + 1}`} />
                  </td>
                  {canEdit ? (
                    <td className="text-center">
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-danger"
                        onClick={() => setList((l) => l.filter((_, j) => j !== i))}
                        disabled={saving || list.length <= 1}
                        title="Remove this reason"
                        aria-label={`Remove ${r.label || `reason ${i + 1}`}`}
                      >
                        <Icon name="deleteForever" size={16} />
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {canEdit ? (
          <div className="d-flex align-items-center justify-content-between flex-wrap">
            <button type="button" className="btn btn-link btn-sm px-0" onClick={() => setList((l) => [...l, { label: '', phrase: '' }])} disabled={saving || list.length >= 12}>
              + Add a reason
            </button>
            {error && dirty ? <small className="text-danger">{error}</small> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
