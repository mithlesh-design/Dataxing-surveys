import { useEffect, useMemo, useState } from 'react';
import { Check, Field, RadioGroup } from '../../ui/FormBits';
import { ButtonSpinner } from '../../ui/States';
import { PRESCREEN_QUESTIONS, SURVEY_STATUSES } from '../../../data/constants';
import { surveyApi } from '../../../api/surveyApi';
import { useApp } from '../../../context/AppContext';
import { validatePartner } from './validation';

const URL_FIELDS = [
  ['completedUrl', 'Completed URL'],
  ['quotaFullUrl', 'Quota Full URL'],
  ['terminateUrl', 'Terminate URL'],
  ['qualityTerminateUrl', 'Quality Terminate URL'],
];

const initialFrom = (directory, row, defaultMarkets) =>
  row
    ? {
        completedUrl: row.completedUrl,
        quotaFullUrl: row.quotaFullUrl,
        terminateUrl: row.terminateUrl,
        qualityTerminateUrl: row.qualityTerminateUrl,
        callbackUrl: row.callbackUrl || '',
        quota: String(row.quota),
        vendorCpi: row.vendorCpi === undefined ? '' : String(row.vendorCpi),
        prescreenVisibility: !!row.prescreenVisibility,
        prescreenQuestionIds: [...(row.prescreenQuestionIds || [])],
        markets: row.markets === 'all' ? 'all' : [...row.markets],
        verisoul: !!row.verisoul,
        status: row.status || 'Test',
      }
    : {
        completedUrl: directory.completedUrl,
        quotaFullUrl: directory.quotaFullUrl,
        terminateUrl: directory.terminateUrl,
        qualityTerminateUrl: directory.qualityTerminateUrl,
        callbackUrl: '',
        quota: '',
        vendorCpi: '',
        prescreenVisibility: false,
        prescreenQuestionIds: [],
        markets: defaultMarkets,
        verisoul: false,
        status: 'Test',
      };

// Partner configuration form (full page: workspace Partners › Add / Edit partner).
// `defaultMarkets` is the market assignment for a new partner: 'all' or a list of market codes.
export default function PartnerForm({ survey, directory, row, onSaved, onCancel, onDirtyChange, defaultMarkets = 'all' }) {
  const { toast, currentUser } = useApp();
  const initial = useMemo(() => initialFrom(directory, row, defaultMarkets), [directory, row, defaultMarkets]);
  const [form, setForm] = useState(initial);
  const [touched, setTouched] = useState({});
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState('');
  const name = row ? row.name : directory.name;

  const childCodes = survey.children.map((c) => c.code);
  const scopedCodes = form.markets === 'all' ? childCodes : form.markets;
  const questionIds = Array.from(
    new Set(survey.children.filter((c) => scopedCodes.includes(c.code) && c.preScreen).flatMap((c) => c.preScreenQuestionIds)),
  );
  const questions = PRESCREEN_QUESTIONS.filter((q) => questionIds.includes(q.id));
  const errors = validatePartner(form, { childCodes, questionIds });
  const err = (k) => (showAll || touched[k] ? errors[k] : '');
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setServerError('');
  };
  const touch = (k) => setTouched((t) => ({ ...t, [k]: true }));

  const submit = async (e) => {
    e.preventDefault();
    if (Object.keys(errors).length) {
      setShowAll(true);
      return;
    }
    setSaving(true);
    setServerError('');
    const payload = {
      ...form,
      quota: Number(form.quota),
      vendorCpi: form.vendorCpi === '' ? '' : String(Number(form.vendorCpi)),
      prescreenQuestionIds: form.prescreenVisibility ? form.prescreenQuestionIds.filter((id) => questionIds.includes(id)) : [],
      markets: form.markets === 'all' ? 'all' : form.markets.filter((m) => childCodes.includes(m)),
    };
    try {
      if (row) await surveyApi.updatePartner(survey.id, row.id, payload, currentUser.name);
      else await surveyApi.addPartner(survey.id, { ...payload, partnerId: directory.id, name: directory.name }, currentUser.name);
      toast('success', row ? `${name} updated.` : `${name} added to ${survey.projectName}.`);
      onSaved();
      return;
    } catch (error) {
      setServerError(error.message);
      setSaving(false);
    }
  };

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const toggleMarket = (code, on) => {
    const list = form.markets === 'all' ? [] : form.markets;
    set('markets', on ? [...list, code] : list.filter((m) => m !== code));
    touch('markets');
  };

  return (
      <form onSubmit={submit} noValidate>
        {serverError ? (
          <div className="alert alert-danger" role="alert">
            {serverError}
          </div>
        ) : null}
        <h6 className="dx-section-title">Redirect URLs</h6>
        <div className="form-row">
        {URL_FIELDS.map(([k, label]) => (
          <Field key={k} label={label} required htmlFor={`pc-${k}`} error={err(k)} className="col-lg-6">
            <input
              id={`pc-${k}`}
              type="url"
              className={`form-control ${err(k) ? 'is-invalid' : ''}`}
              value={form[k]}
              onChange={(e) => set(k, e.target.value)}
              onBlur={() => touch(k)}
            />
          </Field>
        ))}
        </div>
        <Field label="Status Callback URL (optional)" htmlFor="pc-callbackUrl" error={err('callbackUrl')}>
          <input
            id="pc-callbackUrl"
            type="url"
            className={`form-control ${err('callbackUrl') ? 'is-invalid' : ''}`}
            placeholder="https://vendor.example.com/webhook"
            value={form.callbackUrl}
            onChange={(e) => set('callbackUrl', e.target.value)}
            onBlur={() => touch('callbackUrl')}
          />
          <small className="form-text text-muted">Server-to-server webhook URL &mdash; we&apos;ll POST status events to it. Optional.</small>
        </Field>
        <h6 className="dx-section-title mt-2">Quota &amp; cost</h6>
        <div className="form-row">
        <Field label="Quota" required htmlFor="pc-quota" error={err('quota')} className="col-md-6">
          <input
            id="pc-quota"
            className={`form-control ${err('quota') ? 'is-invalid' : ''}`}
            placeholder="Enter..."
            inputMode="numeric"
            value={form.quota}
            onChange={(e) => set('quota', e.target.value)}
            onBlur={() => touch('quota')}
          />
        </Field>
        <Field label="Vendor CPI" htmlFor="pc-cpi" error={err('vendorCpi')} className="col-md-6">
          <input
            id="pc-cpi"
            className={`form-control ${err('vendorCpi') ? 'is-invalid' : ''}`}
            placeholder="Enter CPI amount"
            inputMode="decimal"
            value={form.vendorCpi}
            onChange={(e) => set('vendorCpi', e.target.value)}
            onBlur={() => touch('vendorCpi')}
          />
        </Field>
        </div>

        <h6 className="dx-section-title mt-2">Targeting</h6>
        <Check
          id="pc-prescreen"
          label="Pre-screening visibility to partners"
          checked={form.prescreenVisibility}
          onChange={(v) => set('prescreenVisibility', v)}
        />
        <small className="form-text text-muted mb-2">Tick the specific pre-screening questions this partner should see.</small>
        {form.prescreenVisibility ? (
          <div className="dx-indent mb-3">
            {!scopedCodes.length ? (
              <small className="text-muted">Pick at least one market below &mdash; the question list will appear here.</small>
            ) : !questions.length ? (
              <small className="text-muted">No pre-screening questions are set up on the selected markets.</small>
            ) : (
              questions.map((q) => (
                <Check
                  key={q.id}
                  id={`pc-q-${q.id}`}
                  label={q.text}
                  checked={form.prescreenQuestionIds.includes(q.id)}
                  onChange={(v) => {
                    set('prescreenQuestionIds', v ? [...form.prescreenQuestionIds, q.id] : form.prescreenQuestionIds.filter((x) => x !== q.id));
                    touch('prescreenQuestionIds');
                  }}
                />
              ))
            )}
            {err('prescreenQuestionIds') ? <div className="invalid-feedback d-block">{err('prescreenQuestionIds')}</div> : null}
          </div>
        ) : null}

        <Field label="Market Assignment" className="mt-3">
          <RadioGroup
            name="pc-markets"
            className="dx-radio-stack"
            options={[
              { value: 'all', label: 'Add to all markets' },
              { value: 'specific', label: 'Add to specific markets' },
            ]}
            value={form.markets === 'all' ? 'all' : 'specific'}
            onChange={(v) => set('markets', v === 'all' ? 'all' : [])}
          />
          {form.markets !== 'all' ? (
            <div className="dx-indent mt-1">
              {survey.children.map((c) => (
                <Check key={c.code} id={`pc-m-${c.code}`} label={c.code} checked={form.markets.includes(c.code)} onChange={(v) => toggleMarket(c.code, v)} />
              ))}
              {err('markets') ? <div className="invalid-feedback d-block">{err('markets')}</div> : null}
            </div>
          ) : null}
        </Field>

        <Check id="pc-verisoul" label="Verisoul" checked={form.verisoul} onChange={(v) => set('verisoul', v)} className="mb-3" />

        <Field label="Survey Status" required>
          <RadioGroup name="pc-status" options={SURVEY_STATUSES} value={form.status} onChange={(v) => set('status', v)} />
        </Field>

        <hr />
        <div className="d-flex align-items-center flex-wrap">
          <button type="submit" className="btn btn-primary rounded-pill px-3 mr-2" disabled={saving}>
            {saving ? <ButtonSpinner /> : null}
            {row ? 'Save changes' : 'Add partner'}
          </button>
          <button type="button" className="btn btn-outline-secondary mr-2" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-light"
            disabled={saving || !dirty}
            title="Revert to the last saved values"
            onClick={() => {
              setForm(initial);
              setTouched({});
              setShowAll(false);
              setServerError('');
            }}
          >
            Reset
          </button>
          {showAll && Object.keys(errors).length ? (
            <small className="text-danger ml-3">Fix the highlighted fields to continue.</small>
          ) : null}
        </div>
      </form>
  );
}
