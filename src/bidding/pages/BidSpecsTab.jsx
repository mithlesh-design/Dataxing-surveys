import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import SpecsMatrix from '../components/SpecsMatrix';
import RateCardModal from '../components/RateCardModal';
import { MAX_TARGET_GROUPS, SEGMENTS } from '../constants';
import { RATE_CARDS, rateCardById } from '../rateCards';
import { newTargetGroup, validateSpecs } from '../specs';

const hasValues = (col) => ['n', 'loi', 'ir', 'cpi', 'market'].some((k) => String(col[k] ?? '').trim() !== '');

const errorCount = (errors) => Object.values(errors).reduce((sum, e) => sum + Object.keys(e).length, 0);

// Tab 2: segment, rate card and the feasibility / pricing matrix.
export default function BidSpecsTab() {
  const { basePath, specsDraft: specs, setSpecsDraft, specsDirty, saveSpecs, savingSpecs, discardSpecs, copyQuoteToEmail } = useOutletContext();
  const navigate = useNavigate();
  const { confirm, toast } = useApp();
  const [showRequired, setShowRequired] = useState(false);
  const [rateCardOpen, setRateCardOpen] = useState(false);

  const errors = validateSpecs(specs, { complete: showRequired });
  const problems = errorCount(errors);
  const atMax = specs.columns.length >= MAX_TARGET_GROUPS;
  const card = rateCardById(specs.rateCardId);

  const set = (patch) => setSpecsDraft({ ...specs, ...patch });

  const addColumn = () => {
    if (atMax) return;
    set({ columns: [...specs.columns, newTargetGroup(specs.columns.length + 1)] });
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

  const save = async () => {
    const result = await saveSpecs();
    if (result.errors) toast('error', 'Fix the highlighted specs before saving.');
  };

  const continueToProject = async () => {
    if (Object.keys(validateSpecs(specs, { complete: true })).length) {
      setShowRequired(true);
      toast('warning', 'Complete N, LOI, IR, CPI and Mkt for every target group to continue.');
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
                <label htmlFor="spec-rate-card" className="dx-mini-label d-block">
                  Rate Card
                </label>
                <div className="d-flex align-items-center">
                  <select
                    id="spec-rate-card"
                    className="form-control form-control-sm dx-bid-rate-select"
                    value={specs.rateCardId}
                    onChange={(e) => set({ rateCardId: e.target.value })}
                  >
                    {RATE_CARDS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-outline-secondary btn-sm ml-2 text-nowrap" onClick={() => setRateCardOpen(true)}>
                    View Rate Card
                  </button>
                </div>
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
            {card.name}: {card.description}. CPI is suggested from the segment, LOI and IR; type over a CPI to override it.
          </small>
        </div>
      </div>

      <div className="card dx-inner-card mb-3">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center flex-wrap mb-2">
            <h6 className="dx-section-title mb-0">Feasibility &amp; pricing matrix</h6>
            <small className="text-muted">
              {specs.columns.length} of {MAX_TARGET_GROUPS} target groups
            </small>
          </div>
          <fieldset disabled={savingSpecs} className="dx-bid-fieldset">
            <SpecsMatrix specs={specs} onChange={setSpecsDraft} errors={errors} onRemoveColumn={removeColumn} />
          </fieldset>
        </div>
      </div>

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

      <RateCardModal show={rateCardOpen} onClose={() => setRateCardOpen(false)} specs={specs} onApply={(rateCardId) => set({ rateCardId })} />
    </>
  );
}
