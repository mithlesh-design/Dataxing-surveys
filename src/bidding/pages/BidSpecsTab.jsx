import { useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { Check } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import AddRowMenu from '../components/AddRowMenu';
import SpecsMatrix from '../components/SpecsMatrix';
import CurrencySection from '../components/SpecsCurrency';
import RateCardModal from '../components/RateCardModal';
import ServicesEditor from '../components/ServicesEditor';
import { ClientTableModal, CpiReferencePanel, SpecialAndTargeting, StudyTypeCard } from '../components/SpecsExtras';
import { ALL_DEVICES, DEVICE_OPTIONS, MAX_CUSTOM_ROWS, MAX_TARGET_GROUPS, isDeviceAgnostic, normalizeDevices } from '../constants';
import { rateCardById } from '../rateCards';
import { currencyCode } from '../currency';
import { newCustomRow, newTargetGroup, validateSpecs } from '../specs';

const filled = (v) => String(v ?? '').trim() !== '';

const hasValues = (col) =>
  filled(col.loi) || filled(col.ir) || filled(col.overallN) || col.markets.length > 0 || Object.values(col.custom || {}).some(filled);

const errorCount = (errors) => Object.values(errors).reduce((sum, e) => sum + Object.keys(e).length, 0);

// What still has to be filled in before the bid can go to the Project tab.
const missingMessage = (errors) => {
  const keys = Object.keys(errors);
  if (errors.devices) return 'Choose at least one device.';
  if (errors.currency) {
    const { currency, currencyOther, fxRate } = errors.currency;
    if (currency) return 'Choose the currency.';
    if (currencyOther) return fxRate ? 'Enter the other currency and its exchange rate.' : 'Enter the other currency.';
    return 'Enter the exchange rate for the currency.';
  }
  if (keys.every((k) => k.startsWith('service:'))) return 'Give each additional service a name and a cost, or remove it.';
  const fields = keys.filter((k) => !k.includes(':')).flatMap((k) => Object.keys(errors[k]));
  if (fields.length && fields.every((f) => f === 'overallN')) return 'Enter a valid Overall N for each target group that has it ticked.';
  return 'Every target group needs an audience, LOI, IR, at least one market, and N and CPI for each of its markets.';
};

// Scroll to the first currency field that needs a value, and focus it.
const focusCurrency = (errors) => {
  const id = errors.currency ? 'spec-currency' : errors.currencyOther ? 'spec-currency-other' : 'spec-fx';
  const field = document.getElementById(id);
  if (!field) return;
  field.scrollIntoView({ block: 'center', behavior: 'smooth' });
  field.focus({ preventScroll: true });
};

// Device check boxes. "Device Agnostic" ticks every device.
function DeviceChecks({ value, onChange, disabled, error }) {
  const agnostic = isDeviceAgnostic(value);
  return (
    <div>
      <span className="dx-mini-label d-block">Device Compatibility</span>
      <div className="dx-bid-checks" role="group" aria-label="Device Compatibility">
        <Check id="spec-device-all" label="Device Agnostic" checked={agnostic} disabled={disabled} onChange={(on) => onChange(on ? [...ALL_DEVICES] : [])} />
        {DEVICE_OPTIONS.map((d) => (
          <Check
            key={d.value}
            id={`spec-device-${d.value}`}
            label={d.label}
            checked={value.includes(d.value)}
            disabled={disabled}
            onChange={(on) => onChange(normalizeDevices(on ? [...value, d.value] : value.filter((v) => v !== d.value)))}
          />
        ))}
      </div>
      {error ? <div className="invalid-feedback d-block">{error}</div> : null}
    </div>
  );
}

// Tab 2: the Study Type (chosen first), the assigned rate card (view only), fieldwork days, device compatibility,
// special requirements, the bid's currency, the feasibility / pricing matrix (which the client's own table can fill),
// the historical CPI / IR reference and optional additional services. Every amount on the tab is in the bid's
// currency.
export default function BidSpecsTab() {
  const { bid, setBid, canEdit, basePath, specsDraft: specs, setSpecsDraft, specsDirty, saveSpecs, savingSpecs, discardSpecs, copyQuoteToEmail } = useOutletContext();
  const navigate = useNavigate();
  const { confirm, toast } = useApp();
  const [showRequired, setShowRequired] = useState(false);
  const [rateCardOpen, setRateCardOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);

  const errors = validateSpecs(specs, { complete: showRequired });
  const problems = errorCount(errors);
  const atMax = specs.columns.length >= MAX_TARGET_GROUPS;
  const rowsAtMax = specs.rows.length >= MAX_CUSTOM_ROWS;
  const locked = savingSpecs || !canEdit;
  const card = rateCardById(specs.rateCardId);

  const set = (patch) => setSpecsDraft({ ...specs, ...patch });

  const addColumn = () => {
    if (atMax) return;
    const custom = Object.fromEntries(specs.rows.map((r) => [r.id, '']));
    // The audience of an added target group is chosen in its Target Audience row.
    set({ columns: [...specs.columns, newTargetGroup(specs.columns.length + 1, { custom, segments: [] })] });
  };

  const removeColumn = async (col) => {
    if (specs.columns.length <= 1) return;
    if (hasValues(col)) {
      const ok = await confirm({
        title: 'Remove target group?',
        message: (
          <>
            Remove <strong>{col.label || 'this target group'}</strong> and its specs from the matrix? This takes effect when you save.
          </>
        ),
        confirmText: 'Remove',
        variant: 'danger',
      });
      if (!ok) return;
    }
    setSpecsDraft((current) => ({ ...current, columns: current.columns.filter((c) => c.id !== col.id) }));
  };

  // A new row gets an empty value in every target group, so the draft keeps the saved shape.
  const addRow = (type) => {
    if (rowsAtMax) return;
    const row = newCustomRow(type);
    set({ rows: [...specs.rows, row], columns: specs.columns.map((c) => ({ ...c, custom: { ...c.custom, [row.id]: '' } })) });
  };

  const removeRow = async (row) => {
    if (specs.columns.some((c) => filled(c.custom?.[row.id]))) {
      const ok = await confirm({
        title: 'Remove row?',
        message: (
          <>
            Remove the <strong>{row.label || 'custom'}</strong> row and its values from every target group? This takes effect when you save.
          </>
        ),
        confirmText: 'Remove',
        variant: 'danger',
      });
      if (!ok) return;
    }
    setSpecsDraft((current) => ({
      ...current,
      rows: current.rows.filter((r) => r.id !== row.id),
      columns: current.columns.map((c) => {
        const { [row.id]: _removed, ...custom } = c.custom || {};
        return { ...c, custom };
      }),
    }));
  };

  const save = async () => {
    const result = await saveSpecs();
    if (result.errors) toast('error', 'Fix the highlighted specs before saving.');
  };

  // The client's table becomes target groups of the matrix (replacing the current ones, or after them).
  const applyTable = (columns, mode) => {
    const next = mode === 'replace' ? columns : [...specs.columns, ...columns];
    if (next.length > MAX_TARGET_GROUPS) {
      toast('warning', `Up to ${MAX_TARGET_GROUPS} target groups: the table has too many for this mode.`);
      return;
    }
    set({ columns: next });
    setTableOpen(false);
    setShowRequired(true);
    toast('success', `${columns.length} target group${columns.length === 1 ? '' : 's'} filled from the client's table. Check them, then save.`);
  };

  // Point 5: the Study Type comes first; the specifications open once it is selected.
  if (!bid.studyType) {
    return (
      <>
        <StudyTypeCard bid={bid} onChanged={setBid} disabled={!canEdit} />
        <div className="card dx-inner-card">
          <div className="card-body text-center py-5 text-muted">
            <h5 className="text-body">Select the Study Type to start</h5>
            The rate card, devices, special requirements, the pricing matrix and the quote open once the study type is chosen.
          </div>
        </div>
      </>
    );
  }

  const continueToProject = async () => {
    if (!canEdit) {
      navigate(`${basePath}/project`);
      return;
    }
    const missing = validateSpecs(specs, { complete: true });
    if (Object.keys(missing).length) {
      setShowRequired(true);
      toast('warning', missingMessage(missing));
      // Take the user to the currency when it is what is missing.
      if (!missing.devices && missing.currency) focusCurrency(missing.currency);
      return;
    }
    if (specsDirty) {
      const result = await saveSpecs();
      if (!result.ok) return;
    }
    navigate(`${basePath}/project`);
  };

  let status;
  if (!canEdit) status = <span className="text-muted">Read-only</span>;
  else if (savingSpecs) status = <span>Saving&hellip;</span>;
  else if (problems)
    status = (
      <span>
        <span className="dx-savebar-dot dx-savebar-dot-danger" />
        {problems} field{problems === 1 ? '' : 's'} need{problems === 1 ? 's' : ''} attention.
      </span>
    );
  else if (specsDirty)
    status = (
      <span>
        <span className="dx-savebar-dot" />
        Unsaved changes
      </span>
    );
  else status = <span className="text-muted">All changes saved</span>;

  return (
    <>
      {bid.orders.length ? (
        <div className="alert alert-info" role="note">
          {bid.orders.map((o) => o.projectId).join(', ')} {bid.orders.length === 1 ? 'was' : 'were'} raised from these specs, and changes here do not change{' '}
          {bid.orders.length === 1 ? 'that order' : 'those orders'}. To add a country to the study, use{' '}
          <Link to={`${basePath}/project`} className="alert-link">
            Project &rsaquo; Additional countries
          </Link>
          , so it is recorded separately from the original specs.
        </div>
      ) : null}
      <StudyTypeCard bid={bid} onChanged={setBid} disabled={!canEdit} />
      <div className="card dx-inner-card mb-3">
        <div className="card-body py-3">
          <div className="d-flex flex-wrap align-items-end justify-content-between dx-bid-spec-controls">
            <div className="d-flex flex-wrap align-items-end dx-bid-spec-controls">
              <div>
                <span className="dx-mini-label d-block">Rate Card</span>
                <button type="button" className="btn btn-outline-secondary btn-sm text-nowrap" onClick={() => setRateCardOpen(true)}>
                  View Rate Card
                </button>
              </div>
              <div>
                <label htmlFor="spec-fw-days" className="dx-mini-label d-block mb-0">
                  FW Days <span className="text-muted">(optional)</span>
                </label>
                <input
                  id="spec-fw-days"
                  className="form-control form-control-sm dx-bid-fw-input"
                  placeholder="e.g. 5–7"
                  value={specs.fieldworkDays}
                  onChange={(e) => set({ fieldworkDays: e.target.value })}
                  disabled={locked}
                />
              </div>
              <DeviceChecks value={specs.devices} onChange={(devices) => set({ devices })} disabled={locked} error={errors.devices?.devices} />
            </div>
            <button
              type="button"
              className="btn btn-outline-primary btn-sm"
              onClick={addColumn}
              disabled={atMax || locked}
              title={atMax ? `Up to ${MAX_TARGET_GROUPS} target groups` : undefined}
            >
              + Add Target Group
            </button>
          </div>
          <SpecialAndTargeting specs={specs} onChange={set} disabled={locked} />
          <small className="text-muted d-block mt-2">
            CPI is suggested from the assigned rate card ({card.name}) using each target group's audience, LOI and IR; type over a CPI to override it.
            FW Days is shown in the quote's FW Days column and notes; Device Compatibility sets the device line of the quote notes.
          </small>
          <CurrencySection specs={specs} errors={errors.currency} onChange={set} disabled={locked} />
        </div>
      </div>

      <div className="card dx-inner-card mb-3">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center flex-wrap mb-2 dx-bid-matrix-head">
            <h6 className="dx-section-title mb-0">Feasibility &amp; pricing matrix</h6>
            <div className="d-flex align-items-center flex-wrap dx-bid-matrix-tools">
              <small className="text-muted">
                {specs.columns.length} of {MAX_TARGET_GROUPS} target groups
              </small>
              {canEdit ? (
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setTableOpen(true)} disabled={locked}>
                  Import Client Table
                </button>
              ) : null}
              <AddRowMenu onAdd={addRow} currency={currencyCode(specs)} disabled={rowsAtMax || locked} disabledTitle={`Up to ${MAX_CUSTOM_ROWS} extra rows`} />
            </div>
          </div>
          <fieldset disabled={locked} className="dx-bid-fieldset">
            <SpecsMatrix
              specs={specs}
              onChange={setSpecsDraft}
              errors={errors}
              onRemoveColumn={removeColumn}
              onRemoveRow={removeRow}
              disabled={locked}
            />
          </fieldset>
        </div>
      </div>

      <CpiReferencePanel bid={bid} specs={specs} />

      <ServicesEditor specs={specs} onChange={setSpecsDraft} errors={errors} disabled={locked} />

      <div className={`dx-savebar ${specsDirty ? 'dirty' : ''}`} role="region" aria-label="Specs actions">
        <div className="dx-savebar-status" aria-live="polite">
          {status}
        </div>
        <div className="dx-savebar-actions d-flex flex-wrap align-items-center dx-bid-savebar-actions">
          {specsDirty ? (
            <button type="button" className="btn btn-light" onClick={discardSpecs} disabled={savingSpecs}>
              Discard
            </button>
          ) : null}
          {canEdit ? (
            <>
              <button type="button" className="btn btn-outline-secondary" onClick={copyQuoteToEmail} disabled={savingSpecs}>
                Copy to Email
              </button>
              <button type="button" className="btn btn-outline-primary" onClick={save} disabled={!specsDirty || savingSpecs}>
                {savingSpecs ? <ButtonSpinner /> : null}
                Save Specs
              </button>
            </>
          ) : null}
          <button type="button" className="btn btn-primary rounded-pill px-3" onClick={continueToProject} disabled={savingSpecs}>
            Continue to Project &rarr;
          </button>
        </div>
      </div>

      <RateCardModal show={rateCardOpen} onClose={() => setRateCardOpen(false)} specs={specs} />
      {tableOpen ? <ClientTableModal bid={bid} specs={specs} onApply={applyTable} onClose={() => setTableOpen(false)} /> : null}
    </>
  );
}
