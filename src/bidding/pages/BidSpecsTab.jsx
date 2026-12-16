import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import AddRowMenu from '../components/AddRowMenu';
import SpecsMatrix from '../components/SpecsMatrix';
import RateCardModal from '../components/RateCardModal';
import ServicesEditor from '../components/ServicesEditor';
import { DEVICE_OPTIONS, MAX_CUSTOM_ROWS, MAX_TARGET_GROUPS, SEGMENTS } from '../constants';
import { rateCardById } from '../rateCards';
import { newCustomRow, newTargetGroup, validateSpecs } from '../specs';

const filled = (v) => String(v ?? '').trim() !== '';

const hasValues = (col) =>
  filled(col.loi) || filled(col.ir) || col.markets.length > 0 || Object.values(col.custom || {}).some(filled);

const errorCount = (errors) => Object.values(errors).reduce((sum, e) => sum + Object.keys(e).length, 0);

// Tab 2: segment, the assigned rate card (view only), fieldwork days, device compatibility, the feasibility /
// pricing matrix and optional additional services.
export default function BidSpecsTab() {
  const { basePath, specsDraft: specs, setSpecsDraft, specsDirty, saveSpecs, savingSpecs, discardSpecs, copyQuoteToEmail } = useOutletContext();
  const navigate = useNavigate();
  const { confirm, toast } = useApp();
  const [showRequired, setShowRequired] = useState(false);
  const [rateCardOpen, setRateCardOpen] = useState(false);

  const errors = validateSpecs(specs, { complete: showRequired });
  const problems = errorCount(errors);
  const atMax = specs.columns.length >= MAX_TARGET_GROUPS;
  const rowsAtMax = specs.rows.length >= MAX_CUSTOM_ROWS;
  const card = rateCardById(specs.rateCardId);

  const set = (patch) => setSpecsDraft({ ...specs, ...patch });

  const addColumn = () => {
    if (atMax) return;
    const custom = Object.fromEntries(specs.rows.map((r) => [r.id, '']));
    set({ columns: [...specs.columns, newTargetGroup(specs.columns.length + 1, { custom })] });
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

  const continueToProject = async () => {
    const missing = Object.keys(validateSpecs(specs, { complete: true }));
    if (missing.length) {
      setShowRequired(true);
      toast(
        'warning',
        missing.some((k) => !k.startsWith('service:'))
          ? 'Every target group needs LOI, IR, at least one market, and N and CPI for each of its markets.'
          : 'Give each additional service a name and a cost, or remove it.',
      );
      return;
    }
    if (specsDirty) {
      const result = await saveSpecs();
      if (!result.ok) return;
    }
    navigate(`${basePath}/project`);
  };

  let status;
  if (savingSpecs) status = <span>Saving&hellip;</span>;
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
      <div className="card dx-inner-card mb-3">
        <div className="card-body py-3">
          <div className="d-flex flex-wrap align-items-end justify-content-between dx-bid-spec-controls">
            <div className="d-flex flex-wrap align-items-end dx-bid-spec-controls">
              <div>
                <span className="dx-mini-label d-block">Segment</span>
                <div className="btn-group btn-group-sm" role="group" aria-label="Segment">
                  {SEGMENTS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`btn ${specs.segment === s ? 'btn-dark' : 'btn-outline-dark'}`}
                      aria-pressed={specs.segment === s}
                      onClick={() => set({ segment: s })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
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
                  disabled={savingSpecs}
                />
              </div>
              <div>
                <label htmlFor="spec-device" className="dx-mini-label d-block mb-0">
                  Device Compatibility
                </label>
                <select
                  id="spec-device"
                  className="form-control form-control-sm dx-bid-device-select"
                  value={specs.device}
                  onChange={(e) => set({ device: e.target.value })}
                  disabled={savingSpecs}
                >
                  {DEVICE_OPTIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-outline-primary btn-sm"
              onClick={addColumn}
              disabled={atMax}
              title={atMax ? `Up to ${MAX_TARGET_GROUPS} target groups` : undefined}
            >
              + Add Target Group
            </button>
          </div>
          <small className="text-muted d-block mt-2">
            CPI is suggested from the assigned rate card ({card.name}) using the segment, LOI and IR; type over a CPI to override it.
            FW Days is shown in the quote's FW Days column and notes; Device Compatibility sets the device line of the quote notes.
          </small>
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
              <AddRowMenu onAdd={addRow} disabled={rowsAtMax || savingSpecs} disabledTitle={`Up to ${MAX_CUSTOM_ROWS} extra rows`} />
            </div>
          </div>
          <fieldset disabled={savingSpecs} className="dx-bid-fieldset">
            <SpecsMatrix
              specs={specs}
              onChange={setSpecsDraft}
              errors={errors}
              onRemoveColumn={removeColumn}
              onRemoveRow={removeRow}
              disabled={savingSpecs}
            />
          </fieldset>
        </div>
      </div>

      <ServicesEditor specs={specs} onChange={setSpecsDraft} errors={errors} disabled={savingSpecs} />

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
          <button type="button" className="btn btn-outline-secondary" onClick={copyQuoteToEmail} disabled={savingSpecs}>
            Copy to Email
          </button>
          <button type="button" className="btn btn-outline-primary" onClick={save} disabled={!specsDirty || savingSpecs}>
            {savingSpecs ? <ButtonSpinner /> : null}
            Save Specs
          </button>
          <button type="button" className="btn btn-primary rounded-pill px-3" onClick={continueToProject} disabled={savingSpecs}>
            Continue to Project &rarr;
          </button>
        </div>
      </div>

      <RateCardModal show={rateCardOpen} onClose={() => setRateCardOpen(false)} specs={specs} />
    </>
  );
}
