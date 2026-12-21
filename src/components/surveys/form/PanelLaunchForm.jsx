import Select from 'react-select';
import { Check, Field, RadioGroup, selectPortalProps, selectStyles } from '../../ui/FormBits';

const SMS_MAX = 30;

// "Add pre screening questions": part of the panel launch for panel markets, of the market settings for others.
export function PreScreenFields({ f, child, options }) {
  const { setChild, err, touch } = f;
  const code = child.code;
  const p = (k) => `child.${code}.${k}`;
  const update = (patch) => setChild(code, patch);
  const questionOptions = options.prescreenQuestions.map((q) => ({ value: q.id, label: `${q.text} · ${q.type}` }));

  return (
    <>
      <Check
        id={`ct-${code}-preScreen`}
        label="Add pre screening questions"
        checked={child.preScreen}
        onChange={(v) => update({ preScreen: v })}
        labelClassName="dx-strong-label"
        className="d-flex mb-2"
      />
      {child.preScreen ? (
        <Field label="Pre Screen Questions" htmlFor={`ct-${code}-pq`} error={err(p('preScreenQuestionIds'))}>
          <Select
            inputId={`ct-${code}-pq`}
            isMulti
            options={questionOptions}
            value={questionOptions.filter((o) => child.preScreenQuestionIds.includes(o.value))}
            onChange={(list) => {
              update({ preScreenQuestionIds: (list || []).map((o) => o.value) });
              touch(p('preScreenQuestionIds'));
            }}
            onBlur={() => touch(p('preScreenQuestionIds'))}
            placeholder="Select..."
            styles={selectStyles(!!err(p('preScreenQuestionIds')))}
            {...selectPortalProps}
          />
        </Field>
      ) : null}
    </>
  );
}

/**
 * Panel launch settings of one panel market: how the survey goes out to DataXing panelists and the points they get.
 * Shown on the market's Schedule page (they are not part of the project setup).
 */
export default function PanelLaunchForm({ f, child, options }) {
  const { setChild, err, touch } = f;
  const code = child.code;
  const p = (k) => `child.${code}.${k}`;
  const update = (patch) => setChild(code, patch);
  const inputCls = (k) => `form-control ${err(p(k)) ? 'is-invalid' : ''}`;
  const text = (k, extra = {}) => ({
    id: `ct-${code}-${k}`,
    className: inputCls(k),
    value: child[k],
    onChange: (e) => update({ [k]: e.target.value }),
    onBlur: () => touch(p(k)),
    ...extra,
  });
  // The name is used in the SMS and WhatsApp messages only.
  const needsName = child.sendSurvey.sms || child.sendSurvey.whatsapp;

  return (
    <div className="dx-form-tab">
      <Field label="SMS/WhatsApp Name" required={needsName} htmlFor={`ct-${code}-smsName`} error={err(p('smsName'))}>
        <input {...text('smsName')} placeholder={`Max ${SMS_MAX} characters`} maxLength={SMS_MAX} />
        <small className={`dx-counter ${child.smsName.length >= SMS_MAX ? 'text-danger' : ''}`}>
          {child.smsName.length}/{SMS_MAX}
        </small>
      </Field>
      <div className="dx-preview mb-3">
        <strong>WhatsApp preview:</strong> Hi {'{{userName}}'}, we have a new survey <strong>{child.smsName || '...'}</strong> for you. Click the
        link to participate.
      </div>

      <PreScreenFields f={f} child={child} options={options} />

      <div className="form-row">
        <Field label="Point Allocation" required className="col-md-6">
          <RadioGroup
            name={`pointAlloc-${code}`}
            options={['Manual', 'Auto']}
            value={child.pointAllocation}
            onChange={(v) => update({ pointAllocation: v })}
          />
        </Field>
      </div>

      <div className="form-row">
        <Field label="DX Quota" htmlFor={`ct-${code}-dxQuotaEnabled`} className="col-md-6">
          <div className="dx-check d-flex mt-1">
            <input
              id={`ct-${code}-dxQuotaEnabled`}
              type="checkbox"
              checked={child.dxQuotaEnabled}
              onChange={(e) => update({ dxQuotaEnabled: e.target.checked })}
              aria-label="Enable DX Quota"
            />
          </div>
        </Field>
        <Field label="Send Survey" className="col-md-6">
          <div className="dx-check-row">
            {[
              ['email', 'Email'],
              ['sms', 'SMS'],
              ['whatsapp', 'WhatsApp'],
            ].map(([k, label]) => (
              <Check
                key={k}
                id={`ct-${code}-send-${k}`}
                label={label}
                checked={child.sendSurvey[k]}
                onChange={(v) => {
                  update({ sendSurvey: { ...child.sendSurvey, [k]: v } });
                  touch(p('smsName'));
                }}
              />
            ))}
          </div>
        </Field>
      </div>

      <div className="form-row">
        <Field label="DX Quota" htmlFor={`ct-${code}-dxQuota`} error={err(p('dxQuota'))} className="col-md-6">
          <input {...text('dxQuota')} inputMode="numeric" placeholder="Enter here" disabled={!child.dxQuotaEnabled} />
        </Field>
      </div>

      <div className="form-row">
        <Field label="Complete Points" required htmlFor={`ct-${code}-completePoints`} error={err(p('completePoints'))} className="col-md-6">
          <input {...text('completePoints')} inputMode="numeric" placeholder="Enter here" />
        </Field>
        <Field label="Terminate Points" required htmlFor={`ct-${code}-terminatePoints`} error={err(p('terminatePoints'))} className="col-md-6">
          <input {...text('terminatePoints')} inputMode="numeric" placeholder="Enter here" />
        </Field>
      </div>
      <div className="form-row">
        <Field label="Over Quota Points" required htmlFor={`ct-${code}-overQuotaPoints`} error={err(p('overQuotaPoints'))} className="col-md-6">
          <input {...text('overQuotaPoints')} inputMode="numeric" placeholder="Enter here" />
        </Field>
      </div>

      <Field label="Disclaimer" htmlFor={`ct-${code}-disclaimer`}>
        <textarea {...text('disclaimer')} rows={4} placeholder="Please enter" />
      </Field>
    </div>
  );
}
