import { useRef } from 'react';
import Select from 'react-select';
import { DESCRIPTIONS, PROJECT_ID_PREFIX, SURVEY_STATUSES } from '../../../data/constants';
import { Check, Field, RadioGroup, selectPortalProps, selectStyles } from '../../ui/FormBits';
import { defaultEndDate } from './formState';

// Project-level survey fields (Create step 1 and the workspace Setup tab). Markets live in MarketsEditor.
// `showStatus`: only on Create; in the workspace, status changes go through the confirmed status controls.
export default function ProjectSetupForm({ f, options, showStatus = false }) {
  const { form, set, setChild, err, touch } = f;
  const inputCls = (path) => `form-control ${err(path) ? 'is-invalid' : ''}`;
  const text = (key, extra = {}) => ({
    id: `sf-${key}`,
    className: inputCls(key),
    value: form[key],
    onChange: (e) => set(key, e.target.value),
    onBlur: () => touch(key),
    ...extra,
  });

  // The end date follows the start date (2 months later) until it is changed by hand.
  const followsStart = useRef(false);
  const changeStart = (e) => {
    const start = e.target.value;
    if (!form.endDate || form.endDate === defaultEndDate(form.startDate)) followsStart.current = true;
    if (followsStart.current && start) set('endDate', defaultEndDate(start));
    set('startDate', start);
  };
  const changeEnd = (e) => {
    followsStart.current = false;
    set('endDate', e.target.value);
  };

  const clientOptions = options.clients.map((c) => ({ value: c, label: c }));
  const projectOptions = options.projects.map((p) => ({ value: p.projectName, label: p.projectName }));

  return (
    <div className="dx-form-tab">
      <div className="form-row">
        <div className="col-md-6 mb-3">
          <Field label="Project Name" required htmlFor="sf-projectName" error={err('projectName')} className="mb-0">
            <input {...text('projectName')} placeholder="Enter here" maxLength={80} />
          </Field>
          <div className="dx-check-row mt-2">
            <Check
              id="sf-validateStartEndIp"
              label="Validate Start-End IP"
              checked={form.validateStartEndIp}
              onChange={(v) => set('validateStartEndIp', v)}
            />
            <Check id="sf-validateCountry" label="Validate Country" checked={form.validateCountry} onChange={(v) => set('validateCountry', v)} />
          </div>
        </div>
        <div className="col-md-6 mb-3">
          <Field label="Project ID" required htmlFor="sf-projectNumber" error={err('projectNumber')} className="mb-0">
            <div className="input-group">
              <div className="input-group-prepend">
                <span className="input-group-text">{PROJECT_ID_PREFIX}</span>
              </div>
              <input {...text('projectNumber')} placeholder="1234" maxLength={12} inputMode="numeric" autoComplete="off" />
            </div>
          </Field>
          <div className="mt-2">
            <span className="dx-mini-label">
              Device Compatibility <small className="dx-hint">(which devices this survey supports)</small>
            </span>
            <div className="dx-check-row mt-1">
              <Check id="sf-dev-mobile" label="Mobile" checked={form.devices.mobile} onChange={(v) => set('devices', { ...form.devices, mobile: v })} />
              <Check
                id="sf-dev-desktop"
                label="Desktop/Laptop"
                checked={form.devices.desktop}
                onChange={(v) => set('devices', { ...form.devices, desktop: v })}
              />
              <Check id="sf-dev-tablet" label="Tablet" checked={form.devices.tablet} onChange={(v) => set('devices', { ...form.devices, tablet: v })} />
            </div>
            {err('devices', true) ? <div className="invalid-feedback d-block">{err('devices', true)}</div> : null}
          </div>
        </div>
      </div>

      <div className="form-row">
        <Field label="Description" required htmlFor="sf-description" error={err('description')} className="col-md-6">
          <select {...text('description')}>
            <option value="">--Choose--</option>
            {DESCRIPTIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </Field>
        <Field label="PM Name" required htmlFor="sf-pmName" error={err('pmName')} className="col-md-6">
          <select {...text('pmName')}>
            <option value="">--Choose--</option>
            {options.pms.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
      </div>

      {showStatus ? (
        <Field label="Survey Status" required hint="(initial status; cascades to all markets)" labelClassName="dx-strong-label">
          <RadioGroup
            name="surveyType-parent"
            options={SURVEY_STATUSES}
            value={form.status}
            onChange={(v) => {
              set('status', v);
              form.children.forEach((c) => setChild(c.code, { status: v }));
            }}
          />
        </Field>
      ) : null}

      <div className="form-row">
        <Field label="Client" required htmlFor="sf-client" error={err('client')} className="col-md-6">
          <Select
            inputId="sf-client"
            options={clientOptions}
            value={form.client ? { value: form.client, label: form.client } : null}
            onChange={(o) => {
              set('client', o ? o.value : '');
              touch('client');
            }}
            onBlur={() => touch('client')}
            placeholder="Select..."
            isClearable
            styles={selectStyles(!!err('client'))}
            {...selectPortalProps}
          />
        </Field>
        <Field label="IR" required htmlFor="sf-clientIr" error={err('clientIr')} className="col-md-6">
          <input {...text('clientIr')} placeholder="Enter here" inputMode="decimal" />
        </Field>
      </div>

      <div className="form-row">
        <Field label="Survey Length (in minutes)" required htmlFor="sf-surveyLength" error={err('surveyLength')} className="col-md-6">
          <input {...text('surveyLength')} placeholder="Enter here" inputMode="numeric" />
        </Field>
        <Field label="Speeder Limit (In minutes)" required htmlFor="sf-speederLimit" error={err('speederLimit')} className="col-md-6">
          <input {...text('speederLimit')} placeholder="Enter here" inputMode="numeric" />
        </Field>
      </div>

      <div className="form-row">
        <Field label="Start Date" required htmlFor="sf-startDate" error={err('startDate')} className="col-md-6">
          <input {...text('startDate')} type="date" onChange={changeStart} />
        </Field>
        <Field label="End Date" required htmlFor="sf-endDate" error={err('endDate')} className="col-md-6">
          <input {...text('endDate')} type="date" min={form.startDate || undefined} onChange={changeEnd} />
          <small className="form-text text-muted">2 months after the start date unless you change it.</small>
        </Field>
      </div>

      <div className="form-row">
        <Field label="Cost Per Interview" required htmlFor="sf-costPerInterview" error={err('costPerInterview')} className="col-md-6">
          <input {...text('costPerInterview')} type="number" min="0" step="0.01" placeholder="Enter here" />
        </Field>
        <Field label="Currency" required htmlFor="sf-currency" error={err('currency')} className="col-md-6">
          <input {...text('currency')} placeholder="Enter here" maxLength={3} className={`${inputCls('currency')} dx-uppercase`} />
        </Field>
      </div>

      <div className="form-row">
        <Field label="Exclude Survey Completes" htmlFor="sf-exclude" className="col-md-6">
          <Select
            inputId="sf-exclude"
            isMulti
            options={projectOptions}
            value={form.excludeSurveys.map((p) => ({ value: p, label: p }))}
            onChange={(list) => set('excludeSurveys', (list || []).map((o) => o.value))}
            placeholder="Select..."
            styles={selectStyles(false)}
            {...selectPortalProps}
          />
        </Field>
        <Field label="Survey URL Identifier" required htmlFor="sf-surveyUrlIdentifier" error={err('surveyUrlIdentifier')} className="col-md-6">
          <input {...text('surveyUrlIdentifier')} placeholder="Enter here" />
        </Field>
      </div>
    </div>
  );
}
