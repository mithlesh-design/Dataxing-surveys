import { useState } from 'react';
import Select from 'react-select';
import { isPanelCountry } from '../../../data/constants';
import { Check, Field, RadioGroup, selectPortalProps, selectStyles } from '../../ui/FormBits';
import { parseUrlList } from '../../../utils/csv';
import { isHttpUrl } from './validation';

const SMS_MAX = 30;

function LinksCsvInput({ id, label, required, fileName, count, error, help, onLoad, onClear }) {
  const [parseError, setParseError] = useState('');
  const handle = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) {
      setParseError('Upload a .csv or .txt file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setParseError('File is larger than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const urls = parseUrlList(String(reader.result || ''));
      const bad = urls.filter((u) => !isHttpUrl(u));
      if (!urls.length) setParseError('No links found in the file.');
      else if (bad.length) setParseError(`${bad.length} row(s) are not valid http(s) URLs, e.g. "${bad[0].slice(0, 40)}".`);
      else {
        setParseError('');
        onLoad(file.name, urls);
      }
    };
    reader.onerror = () => setParseError('Could not read the file.');
    reader.readAsText(file);
  };
  return (
    <Field label={label} required={required} htmlFor={id} error={parseError || error} className="col-md-6">
      <input id={id} type="file" accept=".csv,.txt" className="form-control-file" onChange={handle} />
      <small className="form-text text-muted">{help}</small>
      {fileName ? (
        <div className="small mt-1">
          <span className="badge badge-light border">{fileName}</span> {count} link{count === 1 ? '' : 's'}{' '}
          <button type="button" className="btn btn-link btn-sm p-0 ml-1 text-danger" onClick={onClear}>
            Remove
          </button>
        </div>
      ) : null}
    </Field>
  );
}

// Per-market settings (panel markets get the full DataXing panel config). Identity, quota and status
// are rendered by MarketsEditor's market header.
export default function MarketSettingsForm({ f, child, options }) {
  const { setChild, err, touch } = f;
  const code = child.code;
  const panel = isPanelCountry(code);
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

  const questionOptions = options.prescreenQuestions.map((q) => ({ value: q.id, label: `${q.text} · ${q.type}` }));

  const preScreen = (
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

  const links = (
    <>
      <Check
        id={`ct-${code}-useUniqueLinks`}
        label="Use Unique Links"
        checked={child.useUniqueLinks}
        onChange={(v) => update({ useUniqueLinks: v })}
        className="d-flex mb-2"
      />
      {child.useUniqueLinks ? (
        <div className="form-row">
          <LinksCsvInput
            id={`ct-${code}-liveCsv`}
            label="Live Unique Links CSV"
            required
            fileName={child.liveLinksFile}
            count={child.liveLinks.length}
            error={err(p('liveLinks'), true)}
            help="Single column CSV or Excel of URLs. Header `url` optional. Each URL must start with http:// or https://."
            onLoad={(name, urls) => update({ liveLinksFile: name, liveLinks: urls })}
            onClear={() => update({ liveLinksFile: '', liveLinks: [] })}
          />
          <LinksCsvInput
            id={`ct-${code}-testCsv`}
            label="Test Unique Links CSV"
            fileName={child.testLinksFile}
            count={child.testLinks.length}
            help="Upload test links for this survey."
            onLoad={(name, urls) => update({ testLinksFile: name, testLinks: urls })}
            onClear={() => update({ testLinksFile: '', testLinks: [] })}
          />
        </div>
      ) : (
        <>
          <Field label="Survey Test URL" required htmlFor={`ct-${code}-testUrl`} error={err(p('testUrl'))}>
            <input {...text('testUrl')} placeholder="Enter here" type="url" />
          </Field>
          <Field label="Survey Live URL" required htmlFor={`ct-${code}-liveUrl`} error={err(p('liveUrl'))}>
            <input {...text('liveUrl')} placeholder="Enter here" type="url" />
          </Field>
        </>
      )}
    </>
  );

  if (!panel) {
    return (
      <div className="dx-form-tab">
        {links}
        {preScreen}
      </div>
    );
  }

  return (
    <div className="dx-form-tab">
      <Field label="SMS/WhatsApp Name" required htmlFor={`ct-${code}-smsName`} error={err(p('smsName'))}>
        <input {...text('smsName')} placeholder={`Max ${SMS_MAX} characters`} maxLength={SMS_MAX} />
        <small className={`dx-counter ${child.smsName.length >= SMS_MAX ? 'text-danger' : ''}`}>
          {child.smsName.length}/{SMS_MAX}
        </small>
      </Field>
      <div className="dx-preview mb-3">
        <strong>WhatsApp preview:</strong> Hi {'{{userName}}'}, we have a new survey <strong>{child.smsName || '...'}</strong> for you. Click the
        link to participate.
      </div>

      {preScreen}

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
        <Field label="Send Survey" required className="col-md-6" error={err(p('sendSurvey'))}>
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
                  touch(p('sendSurvey'));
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

      <Check id={`ct-${code}-verisoul`} label="Verisoul" checked={child.verisoul} onChange={(v) => update({ verisoul: v })} className="d-flex mb-3" />

      {links}
    </div>
  );
}
