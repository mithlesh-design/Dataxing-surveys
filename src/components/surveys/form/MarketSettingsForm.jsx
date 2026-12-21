import { useState } from 'react';
import { Link } from 'react-router-dom';
import { isPanelCountry } from '../../../data/constants';
import { Check, Field } from '../../ui/FormBits';
import { parseUrlList } from '../../../utils/csv';
import { PreScreenFields } from './PanelLaunchForm';
import { isHttpUrl } from './validation';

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

/**
 * Per-market settings: the survey links, plus pre-screening for external markets. Panel markets have their panel
 * launch settings (SMS / WhatsApp, points, DX Quota, Send Survey...) on their Schedule page, `schedulePath` once the
 * market is saved. Identity, quota and status are rendered by MarketsEditor's market header.
 */
export default function MarketSettingsForm({ f, child, options, schedulePath = '' }) {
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

  if (!isPanelCountry(code)) {
    return (
      <div className="dx-form-tab">
        {links}
        <PreScreenFields f={f} child={child} options={options} />
      </div>
    );
  }

  return (
    <div className="dx-form-tab">
      {links}
      <Check id={`ct-${code}-verisoul`} label="Verisoul" checked={child.verisoul} onChange={(v) => update({ verisoul: v })} className="d-flex mb-3" />
      <div className="alert alert-light border small mb-3">
        Panel launch settings (SMS/WhatsApp name, pre-screening, points, DX Quota, Send Survey, disclaimer) are on this market&apos;s{' '}
        {schedulePath ? <Link to={schedulePath}>Schedule page</Link> : <strong>Schedule page</strong>}
        {schedulePath ? '.' : ', available once the project is created.'}
      </div>
    </div>
  );
}
