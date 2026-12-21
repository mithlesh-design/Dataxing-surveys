import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { Field, RadioGroup } from '../../../components/ui/FormBits';
import { ButtonSpinner } from '../../../components/ui/States';
import { validateEmailSchedule } from '../../../components/surveys/form/validation';
import { audienceLabel, childNameOf, emailScheduleStatus, surveyApi } from '../../../api/surveyApi';
import { countryName, isPanelCountry } from '../../../data/constants';
import { useApp } from '../../../context/AppContext';
import { formatDateTime, toDateTimeInput } from '../../../utils/format';

// New emails default to tomorrow at 10:00 local time.
const defaultSendAt = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return toDateTimeInput(d);
};

// Full-page Schedule / Edit email (child project › Schedule).
export default function EmailScheduleFormPage() {
  const { scheduleId } = useParams();
  const navigate = useNavigate();
  const { survey, child, reload, basePath, setPageGuard, bypass } = useOutletContext();
  const { toast, currentUser } = useApp();
  const schedulePath = `${basePath}/schedule`;
  const row = scheduleId ? survey.emailSchedules.find((e) => e.id === scheduleId && e.code === child.code) : null;
  const templates = survey.emailTemplates.filter((t) => t.code === child.code && t.active);
  const initial = useMemo(
    () =>
      row
        ? { templateId: row.templateId, sendAt: toDateTimeInput(row.sendAt), audience: row.audience, limit: row.limit ? String(row.limit) : '' }
        : { templateId: templates.length === 1 ? templates[0].id : '', sendAt: defaultSendAt(), audience: 'all', limit: '' },
    // `templates` is derived from the survey; only the first render's default matters for a new email.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [row],
  );
  const [form, setForm] = useState(initial);
  const [touched, setTouched] = useState({});
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState(null);

  const errors = validateEmailSchedule(form);
  const err = (k) => (serverError?.field === k ? serverError.message : showAll || touched[k] ? errors[k] : '');
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  useEffect(() => {
    setPageGuard({ dirty, message: 'This email has not been scheduled yet. Leave without saving?' });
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

  const submit = async (e) => {
    e.preventDefault();
    if (Object.keys(errors).length) {
      setShowAll(true);
      return;
    }
    setSaving(true);
    setServerError(null);
    const payload = {
      id: row?.id,
      templateId: form.templateId,
      sendAt: new Date(form.sendAt).toISOString(),
      audience: form.audience,
      limit: form.audience === 'limit' ? Number(form.limit) : null,
    };
    try {
      await surveyApi.saveEmailSchedule(survey.id, child.code, payload, currentUser.name);
      toast('success', row ? 'Scheduled email updated.' : `Email scheduled for ${formatDateTime(payload.sendAt)}.`);
      await reload();
      leave();
    } catch (error) {
      setServerError({ message: error.message, field: error.field });
      setSaving(false);
    }
  };

  let blocked = '';
  if (!isPanelCountry(child.code)) blocked = `${countryName(child.code)} is not a DataXing panel market, so emails cannot be scheduled.`;
  else if (scheduleId && !row) blocked = 'This scheduled email no longer exists.';
  else if (row && emailScheduleStatus(row) !== 'Scheduled') blocked = 'This email was already sent or cancelled, so it can no longer be edited.';
  else if (!child.sendSurvey?.email) blocked = `Email is not enabled for ${child.code}. Turn it on under Panel launch › Send Survey first.`;
  else if (!templates.length) blocked = 'There is no active email template for this market yet. Create one first.';

  const chosen = templates.find((t) => t.id === form.templateId);
  const preview = { audience: form.audience, limit: form.limit || '…' };

  return (
    <>
      <Link to={schedulePath} className="dx-back-link">
        &larr; Back to schedule
      </Link>
      <div className="card dx-inner-card">
        <div className="card-body">
          <h5 className="dx-page-subtitle">{row ? 'Edit scheduled email' : 'Schedule email'}</h5>
          <p className="text-muted small">
            {childNameOf(survey, child)} &middot; sent to {countryName(child.code)} panelists
          </p>

          {blocked ? (
            <div className="alert alert-warning mb-0">
              {blocked} <Link to={schedulePath}>Back to schedule</Link>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              {serverError && !serverError.field ? (
                <div className="alert alert-danger" role="alert">
                  {serverError.message}
                </div>
              ) : null}
              <div className="form-row">
                <Field label="Template" required htmlFor="es-template" error={err('templateId')} className="col-md-6">
                  <select
                    id="es-template"
                    className={`form-control ${err('templateId') ? 'is-invalid' : ''}`}
                    value={form.templateId}
                    onChange={(e) => set('templateId', e.target.value)}
                    onBlur={() => touch('templateId')}
                  >
                    <option value="">--Choose--</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  {chosen ? <small className="form-text text-muted text-break">Subject: {chosen.subject}</small> : null}
                </Field>
                <Field label="Send date & time" required htmlFor="es-sendAt" error={err('sendAt')} className="col-md-6">
                  <input
                    id="es-sendAt"
                    type="datetime-local"
                    className={`form-control ${err('sendAt') ? 'is-invalid' : ''}`}
                    min={toDateTimeInput(new Date())}
                    value={form.sendAt}
                    onChange={(e) => set('sendAt', e.target.value)}
                    onBlur={() => touch('sendAt')}
                  />
                </Field>
              </div>
              <Field label="Audience" required>
                <RadioGroup
                  name="es-audience"
                  options={[
                    { value: 'all', label: `All eligible ${countryName(child.code)} panelists` },
                    { value: 'limit', label: 'Limit the number of invites' },
                  ]}
                  value={form.audience}
                  onChange={(v) => set('audience', v)}
                />
              </Field>
              {form.audience === 'limit' ? (
                <div className="form-row">
                  <Field label="Invite limit" required htmlFor="es-limit" error={err('limit')} className="col-md-4">
                    <input
                      id="es-limit"
                      type="number"
                      min="1"
                      className={`form-control ${err('limit') ? 'is-invalid' : ''}`}
                      placeholder="e.g. 500"
                      value={form.limit}
                      onChange={(e) => set('limit', e.target.value)}
                      onBlur={() => touch('limit')}
                    />
                  </Field>
                </div>
              ) : null}

              {chosen && !errors.sendAt ? (
                <div className="alert alert-light border small mb-0">
                  Sends <strong>{chosen.name}</strong> to {audienceLabel(preview).toLowerCase()} on{' '}
                  <strong>{formatDateTime(new Date(form.sendAt))}</strong>.
                </div>
              ) : null}

              <hr />
              <div className="d-flex align-items-center flex-wrap">
                <button type="submit" className="btn btn-primary rounded-pill px-3 mr-2" disabled={saving}>
                  {saving ? <ButtonSpinner /> : null}
                  {row ? 'Save changes' : 'Schedule email'}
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
