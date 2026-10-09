import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { Check, Field } from '../../../components/ui/FormBits';
import { ButtonSpinner } from '../../../components/ui/States';
import { validateEmailTemplate } from '../../../components/surveys/form/validation';
import { childNameOf, surveyApi } from '../../../api/surveyApi';
import { countryName } from '../../../data/constants';
import { useApp } from '../../../context/AppContext';

const TOKENS = [
  ['{{userName}}', 'Panelist name'],
  ['{{surveyLink}}', 'Survey link'],
  ['{{points}}', 'Complete points'],
];

const BLANK = {
  name: '',
  subject: '',
  body: 'Hi {{userName}},\n\nWe have a new survey for you. Complete it to earn {{points}} points.\n\n{{surveyLink}}\n\nThank you,\nDataXing',
  active: true,
};

// Full-page Create / Edit email template (child project › Schedule).
export default function EmailTemplateFormPage() {
  const { templateId } = useParams();
  const navigate = useNavigate();
  const { survey, child, reload, basePath, setPageGuard, bypass } = useOutletContext();
  const { toast, currentUser } = useApp();
  const schedulePath = `${basePath}/schedule`;
  const row = templateId ? survey.emailTemplates.find((t) => t.id === templateId && t.code === child.code) : null;
  const initial = useMemo(() => (row ? { name: row.name, subject: row.subject, body: row.body, active: row.active } : BLANK), [row]);
  const [form, setForm] = useState(initial);
  const [touched, setTouched] = useState({});
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState(null);
  const bodyRef = useRef(null);

  const errors = validateEmailTemplate(form);
  const err = (k) => (serverError?.field === k ? serverError.message : showAll || touched[k] ? errors[k] : '');
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  useEffect(() => {
    setPageGuard({ dirty, message: 'Your email template has not been saved. Leave without saving?' });
  }, [dirty, setPageGuard]);

  // Release the guard when this page unmounts.
  useEffect(() => () => setPageGuard({ dirty: false, message: '' }), [setPageGuard]);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setServerError(null);
  };
  const touch = (k) => setTouched((t) => ({ ...t, [k]: true }));

  const leave = () => {
    bypass();
    setPageGuard({ dirty: false, message: '' });
    navigate(schedulePath);
  };

  const insertToken = (token) => {
    const el = bodyRef.current;
    const start = el ? el.selectionStart : form.body.length;
    const end = el ? el.selectionEnd : form.body.length;
    set('body', form.body.slice(0, start) + token + form.body.slice(end));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const sample = {
    '{{userName}}': 'Priya',
    '{{surveyLink}}': `https://dataxing.com/s/${survey.surveyUniqueId}?market=${child.code}`,
    '{{points}}': String(child.completePoints || 0),
  };
  const fill = (text) => text.replace(/\{\{(userName|surveyLink|points)\}\}/g, (m) => sample[m]);

  const submit = async (e) => {
    e.preventDefault();
    if (Object.keys(errors).length) {
      setShowAll(true);
      return;
    }
    setSaving(true);
    setServerError(null);
    try {
      await surveyApi.saveEmailTemplate(survey.id, child.code, { ...form, id: row?.id }, currentUser.name);
      toast('success', row ? `${form.name.trim()} saved.` : `Template ${form.name.trim()} created.`);
      await reload();
      leave();
    } catch (error) {
      setServerError({ message: error.message, field: error.field });
      setSaving(false);
    }
  };

  return (
    <>
      <Link to={schedulePath} className="dx-back-link">
        &larr; Back to schedule
      </Link>
      <div className="card dx-inner-card">
        <div className="card-body">
          <h5 className="dx-page-subtitle">{row ? `Edit email template: ${row.name}` : 'Create email template'}</h5>
          <p className="text-muted small">
            {childNameOf(survey, child)} &middot; sent to {countryName(child.code)} panelists
          </p>

          {templateId && !row ? (
            <div className="alert alert-warning mb-0">
              This template no longer exists. <Link to={schedulePath}>Back to schedule</Link>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              {serverError && !serverError.field ? (
                <div className="alert alert-danger" role="alert">
                  {serverError.message}
                </div>
              ) : null}
              <div className="row">
                <div className="col-lg-7">
                  <Field label="Template Name" required htmlFor="et-name" error={err('name')}>
                    <input
                      id="et-name"
                      className={`form-control ${err('name') ? 'is-invalid' : ''}`}
                      placeholder="e.g. Wave 1 invite"
                      maxLength={60}
                      value={form.name}
                      onChange={(e) => set('name', e.target.value)}
                      onBlur={() => touch('name')}
                    />
                  </Field>
                  <Field label="Subject" required htmlFor="et-subject" error={err('subject')}>
                    <input
                      id="et-subject"
                      className={`form-control ${err('subject') ? 'is-invalid' : ''}`}
                      placeholder="e.g. A new survey is waiting for you"
                      maxLength={150}
                      value={form.subject}
                      onChange={(e) => set('subject', e.target.value)}
                      onBlur={() => touch('subject')}
                    />
                  </Field>
                  <Field label="Body" required hint="Click a placeholder to insert it at the cursor." htmlFor="et-body" error={err('body')}>
                    <div className="mb-2">
                      {TOKENS.map(([token, label]) => (
                        <button
                          type="button"
                          key={token}
                          className="btn btn-outline-secondary btn-sm mr-1 mb-1"
                          title={label}
                          onClick={() => insertToken(token)}
                        >
                          {token}
                        </button>
                      ))}
                    </div>
                    <textarea
                      id="et-body"
                      ref={bodyRef}
                      rows={10}
                      className={`form-control ${err('body') ? 'is-invalid' : ''}`}
                      value={form.body}
                      onChange={(e) => set('body', e.target.value)}
                      onBlur={() => touch('body')}
                    />
                  </Field>
                  <Check id="et-active" label="Active (can be used for scheduled emails)" checked={form.active} onChange={(v) => set('active', v)} />
                  {err('active') ? <div className="invalid-feedback d-block">{err('active')}</div> : null}
                </div>
                <div className="col-lg-5 mt-3 mt-lg-0">
                  <h6 className="dx-section-title">Preview</h6>
                  <div className="dx-email-preview">
                    <div className="dx-email-preview-subject">{form.subject.trim() ? fill(form.subject) : <span className="text-muted">(no subject)</span>}</div>
                    <div className="dx-email-preview-body">{form.body.trim() ? fill(form.body) : <span className="text-muted">(empty body)</span>}</div>
                  </div>
                  <small className="text-muted">Placeholders are filled with sample values here and with each panelist&apos;s details when sent.</small>
                </div>
              </div>

              <hr />
              <div className="d-flex align-items-center flex-wrap">
                <button type="submit" className="btn btn-primary rounded-pill px-3 mr-2" disabled={saving}>
                  {saving ? <ButtonSpinner /> : null}
                  {row ? 'Save changes' : 'Create template'}
                </button>
                <button type="button" className="btn btn-outline-secondary mr-2" onClick={() => navigate(schedulePath)} disabled={saving}>
                  Cancel
                </button>
                {showAll && Object.keys(errors).length ? <small className="text-danger ml-3">Fix the highlighted fields to continue.</small> : null}
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
