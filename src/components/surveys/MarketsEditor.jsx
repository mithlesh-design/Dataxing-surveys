import { useState } from 'react';
import Select from 'react-select';
import { COUNTRIES, countryName, isPanelCountry } from '../../data/constants';
import { childNameOf } from '../../api/surveyApi';
import { useApp } from '../../context/AppContext';
import { Field, selectPortalProps, selectStyles } from '../ui/FormBits';
import StatusSelect from './StatusSelect';
import MarketSettingsForm from './form/MarketSettingsForm';
import { formChild, formFromSurvey } from './form/formState';
import { childPath } from '../../utils/routes';

const STATUS_CLASS = { Test: 'test', Live: 'live', 'On Hold': 'hold', 'Ids Awaited': 'awaited', End: 'end' };

export const StatusDot = ({ status }) => <span className={`dx-status-dot dx-status-${STATUS_CLASS[status] || 'test'}`} title={status} />;

function AddMarket({ existing, onAdd }) {
  const [open, setOpen] = useState(false);
  const options = COUNTRIES.filter((c) => !existing.includes(c.code)).map((c) => ({
    value: c.code,
    label: `${c.name} (${c.code})${isPanelCountry(c.code) ? ' · panel' : ''}`,
  }));
  if (!open)
    return (
      <button type="button" className="btn btn-outline-primary btn-sm btn-block" onClick={() => setOpen(true)}>
        + Add market
      </button>
    );
  return (
    <div className="dx-add-market">
      <Select
        inputId="add-market"
        aria-label="Choose a country to add"
        autoFocus
        menuIsOpen
        options={options}
        placeholder="Search country..."
        onChange={(o) => {
          if (o) onAdd(o.value);
          setOpen(false);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
          }
        }}
        styles={selectStyles(false)}
        {...selectPortalProps}
      />
    </div>
  );
}

/**
 * Master-detail market editor.
 * `survey` is the saved survey (workspace) or null (create). Saved markets get a live StatusSelect;
 * draft markets inherit `newMarketStatus` until the survey is saved.
 * `lockCode` (child project workspace) shows only that market: no adding or removing markets.
 * The draft keeps every market, so saving leaves the other markets untouched.
 */
export default function MarketsEditor({ f, options, survey = null, selected, onSelect, newMarketStatus, onStatusChanged, onDuplicate, lockCode = null }) {
  const { confirm } = useApp();
  const { form, setChild, setChildren, err, touch, validation, showAll } = f;
  const children = lockCode ? form.children.filter((c) => c.code === lockCode) : form.children;
  const current = children.find((c) => c.code === selected) || children[0] || null;
  const savedOf = (child) => (survey && child.id ? survey.children.find((c) => c.id === child.id) : null);
  const totalQuota = children.reduce((sum, c) => sum + (Number(c.clientQuota) || 0), 0);

  const add = (code) => {
    // Re-adding a market that exists on the saved survey restores it instead of creating a new one.
    const saved = survey?.children.find((c) => c.code === code);
    const child = saved ? formFromSurvey({ ...survey, children: [saved] }).children[0] : { ...formChild(code), status: newMarketStatus };
    setChildren((list) => [...list, child]);
    onSelect(code);
  };

  const remove = async (child) => {
    const saved = savedOf(child);
    if (saved) {
      const ok = await confirm({
        title: 'Remove market?',
        message: (
          <>
            Removing <strong>{countryName(child.code)}</strong> deletes the child survey <strong>{childNameOf(survey, saved)}</strong>{' '}
            and its fieldwork data when you save. Continue?
          </>
        ),
        confirmText: 'Remove',
        variant: 'danger',
      });
      if (!ok) return;
    }
    const rest = form.children.filter((c) => c.code !== child.code);
    setChildren(() => rest);
    onSelect(rest[0]?.code || null);
  };

  const hasErrors = (code) => !!validation.children[code];
  const projectName = form.projectName || 'Project';

  return (
    <div className="dx-markets">
      <aside className="dx-markets-list card dx-inner-card">
        <div className="card-body p-2">
          <div className="d-flex justify-content-between align-items-baseline px-2 pt-1 pb-2">
            <strong>{lockCode ? 'Market' : `Markets (${children.length})`}</strong>
            <small className="text-muted">Quota {totalQuota}</small>
          </div>
          {/* phone: markets collapse into a select */}
          {children.length ? (
            <select
              className="form-control mb-2 dx-markets-select"
              aria-label="Select market"
              value={current?.code || ''}
              onChange={(e) => onSelect(e.target.value)}
            >
              {children.map((c) => (
                <option key={c.code} value={c.code}>
                  {`${c.code} — ${countryName(c.code)}`}
                  {hasErrors(c.code) ? ' (needs attention)' : ''}
                </option>
              ))}
            </select>
          ) : null}
          <ul className="list-unstyled mb-2 dx-markets-items" role="listbox" aria-label="Markets">
            {children.map((c) => {
              const saved = savedOf(c);
              return (
                <li key={c.code}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={current?.code === c.code}
                    className={`dx-market-item ${current?.code === c.code ? 'active' : ''}`}
                    onClick={() => onSelect(c.code)}
                  >
                    <StatusDot status={saved ? saved.status : c.status} />
                    <span className="dx-market-code">{c.code}</span>
                    <span className="dx-market-name text-truncate">{countryName(c.code)}</span>
                    {isPanelCountry(c.code) ? <span className="badge badge-primary dx-panel-badge">panel</span> : null}
                    {!saved && survey ? <span className="badge badge-warning ml-1">new</span> : null}
                    {hasErrors(c.code) ? <span className="dx-market-error" title="Needs attention" aria-label="Needs attention" /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
          {lockCode ? null : (
            <>
              <AddMarket existing={children.map((c) => c.code)} onAdd={add} />
              {err('countries', showAll) ? <div className="invalid-feedback d-block px-1">{err('countries', true)}</div> : null}
            </>
          )}
        </div>
      </aside>

      <section className="dx-market-detail">
        {!current ? (
          <div className="card dx-inner-card">
            <div className="card-body text-center py-5">
              <h6>No markets yet</h6>
              <p className="text-muted mb-0">Add a market to set its quota and survey URLs. Each market becomes a child survey.</p>
            </div>
          </div>
        ) : (
          <div className="card dx-inner-card">
            <div className="card-body">
              <div className="dx-market-head">
                <div>
                  <h5 className="mb-1">
                    {`${projectName}_${current.code}${current.suffix ? `_${current.suffix}` : ''}`}
                  </h5>
                  <div className="text-muted small">
                    {countryName(current.code)} ({current.code}){isPanelCountry(current.code) ? ' · DataXing panel market' : ' · external market'}
                  </div>
                </div>
                <div className="dx-market-head-actions">
                  {savedOf(current) ? (
                    <StatusSelect survey={survey} child={savedOf(current)} onChanged={onStatusChanged} label="Status" />
                  ) : (
                    <span className="small text-muted">
                      Status: <strong>{survey ? newMarketStatus : current.status}</strong>
                      {survey ? ' (on save)' : ''}
                    </span>
                  )}
                </div>
              </div>

              <div className="form-row mt-3">
                <Field
                  label="Client Quota"
                  required
                  htmlFor={`mk-${current.code}-quota`}
                  error={err(`child.${current.code}.clientQuota`, true)}
                  className="col-md-4"
                >
                  <input
                    id={`mk-${current.code}-quota`}
                    type="number"
                    min="1"
                    className={`form-control ${err(`child.${current.code}.clientQuota`, true) ? 'is-invalid' : ''}`}
                    placeholder="Enter quota"
                    value={current.clientQuota}
                    onChange={(e) => setChild(current.code, { clientQuota: e.target.value })}
                  />
                </Field>
                <Field
                  label="Child Project Name"
                  htmlFor={`mk-${current.code}-suffix`}
                  error={err(`child.${current.code}.suffix`)}
                  className="col-md-8"
                >
                  <div className="input-group">
                    <div className="input-group-prepend">
                      <span className="input-group-text dx-prefix" title={`${projectName}_${current.code}_`}>
                        {`${projectName}_${current.code}_`}
                      </span>
                    </div>
                    <input
                      id={`mk-${current.code}-suffix`}
                      className={`form-control ${err(`child.${current.code}.suffix`) ? 'is-invalid' : ''}`}
                      placeholder="optional suffix"
                      maxLength={20}
                      value={current.suffix}
                      onChange={(e) => setChild(current.code, { suffix: e.target.value })}
                      onBlur={() => touch(`child.${current.code}.suffix`)}
                    />
                  </div>
                </Field>
              </div>

              <hr className="mt-0" />
              <MarketSettingsForm
                key={current.code}
                f={f}
                child={current}
                options={options}
                schedulePath={savedOf(current) ? childPath(survey.id, current.code, 'schedule') : ''}
              />

              <div className="dx-danger-zone">
                <div>
                  <strong>Remove this market</strong>
                  <div className="small text-muted">
                    {lockCode
                      ? `Markets are added and removed from the ${projectName} Markets tab.`
                      : savedOf(current)
                        ? 'Deletes the child survey and its fieldwork when you save.'
                        : 'Not saved yet — removes it from this draft.'}
                  </div>
                </div>
                <div className="text-nowrap">
                  {onDuplicate && savedOf(current) ? (
                    <button type="button" className="btn btn-outline-info btn-sm mr-2" onClick={() => onDuplicate(savedOf(current))}>
                      Duplicate as new survey
                    </button>
                  ) : null}
                  {lockCode ? null : (
                    <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => remove(current)}>
                      Remove market
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
