import { countryName } from '../../data/constants';
import { SPEC_MARKETS } from '../constants';
import { formatUsd } from '../format';
import { SPEC_ROWS, lineTotal, specsTotal, suggestedCpiFor } from '../specs';

const NUMBER_ROWS = {
  n: { min: 1, step: 1, suffix: '', placeholder: 'e.g. 500' },
  loi: { min: 1, step: 1, suffix: 'min', placeholder: 'e.g. 15' },
  ir: { min: 0, step: 'any', suffix: '%', placeholder: 'e.g. 40' },
};

function CellError({ message }) {
  return message ? <div className="invalid-feedback d-block">{message}</div> : null;
}

/**
 * Editable feasibility / pricing matrix: one column per target group, one row per spec.
 * CPI is suggested from the rate card until it is typed over (manual override, resettable).
 */
export default function SpecsMatrix({ specs, onChange, errors, onRemoveColumn }) {
  const setColumn = (id, patch) => onChange({ ...specs, columns: specs.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const setInclude = (key, value) => onChange({ ...specs, include: { ...specs.include, [key]: value } });
  const err = (col, key) => errors[col.id]?.[key] || '';
  const total = specsTotal(specs);
  const single = specs.columns.length <= 1;

  const numberCell = (col, row) => {
    const cfg = NUMBER_ROWS[row.key];
    const message = err(col, row.key);
    return (
      <>
        <div className={`input-group input-group-sm ${message ? 'is-invalid' : ''}`}>
          <input
            type="number"
            inputMode="decimal"
            min={cfg.min}
            step={cfg.step}
            className={`form-control ${message ? 'is-invalid' : ''}`}
            placeholder={cfg.placeholder}
            value={col[row.key]}
            onChange={(e) => setColumn(col.id, { [row.key]: e.target.value })}
            aria-label={`${row.label} for ${col.label || 'target group'}`}
          />
          {cfg.suffix ? (
            <div className="input-group-append">
              <span className="input-group-text">{cfg.suffix}</span>
            </div>
          ) : null}
        </div>
        <CellError message={message} />
      </>
    );
  };

  const cpiCell = (col) => {
    const suggested = suggestedCpiFor(col, specs);
    const message = err(col, 'cpi');
    const value = col.cpiManual ? col.cpi : suggested === null ? '' : String(suggested);
    let hint;
    if (col.cpiManual) {
      hint = (
        <>
          Manual override
          {suggested !== null ? (
            <>
              {' · '}
              <button type="button" className="btn btn-link p-0 dx-bid-cpi-reset" onClick={() => setColumn(col.id, { cpi: '', cpiManual: false })}>
                use rate card ({formatUsd(suggested)})
              </button>
            </>
          ) : null}
        </>
      );
    } else if (suggested !== null) hint = 'From rate card';
    else if (col.loi && col.ir) hint = 'Outside the rate card, enter a CPI';
    else hint = 'Enter LOI and IR for a suggestion';
    return (
      <>
        <div className="input-group input-group-sm">
          <div className="input-group-prepend">
            <span className="input-group-text">$</span>
          </div>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            className={`form-control dx-bid-cpi-input ${message ? 'is-invalid' : ''}`}
            placeholder="—"
            value={value}
            onChange={(e) => setColumn(col.id, { cpi: e.target.value, cpiManual: true })}
            aria-label={`CPI for ${col.label || 'target group'}`}
          />
        </div>
        <CellError message={message} />
        <div className="dx-bid-cpi-hint">{hint}</div>
      </>
    );
  };

  const marketCell = (col) => {
    const message = err(col, 'market');
    return (
      <>
        <select
          className={`form-control form-control-sm ${message ? 'is-invalid' : ''}`}
          value={col.market}
          onChange={(e) => setColumn(col.id, { market: e.target.value })}
          aria-label={`Market for ${col.label || 'target group'}`}
        >
          <option value="">--Choose--</option>
          {SPEC_MARKETS.map((code) => (
            <option key={code} value={code}>
              {code} – {countryName(code)}
            </option>
          ))}
        </select>
        <CellError message={message} />
      </>
    );
  };

  const cell = (col, row) => {
    if (row.key === 'cpi') return cpiCell(col);
    if (row.key === 'market') return marketCell(col);
    return numberCell(col, row);
  };

  return (
    <div className="table-responsive dx-bid-matrix-wrap">
      <table className="table table-sm table-bordered dx-table dx-bid-matrix mb-0">
        <thead>
          <tr>
            <th scope="col" className="dx-bid-spec-col">
              Specification
              <div className="dx-bid-cpi-hint font-weight-normal">Tick to include in the quote</div>
            </th>
            {specs.columns.map((col, i) => (
              <th scope="col" key={col.id}>
                <div className="dx-bid-col-head">
                  <span className="dx-bid-col-index">{i + 1}</span>
                  <input
                    className={`form-control form-control-sm ${err(col, 'label') ? 'is-invalid' : ''}`}
                    value={col.label}
                    maxLength={40}
                    onChange={(e) => setColumn(col.id, { label: e.target.value })}
                    aria-label={`Name of target group ${i + 1}`}
                  />
                  <button
                    type="button"
                    className="close dx-bid-col-remove"
                    onClick={() => onRemoveColumn(col)}
                    disabled={single}
                    title={single ? 'A bid needs at least one target group' : 'Remove target group'}
                    aria-label={`Remove ${col.label || `target group ${i + 1}`}`}
                  >
                    <span aria-hidden="true">&times;</span>
                  </button>
                </div>
                <CellError message={err(col, 'label')} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SPEC_ROWS.map((row) => (
            <tr key={row.key} className={row.key === 'cpi' ? 'dx-bid-cpi-row' : ''}>
              <th scope="row" className="dx-bid-spec-col">
                <div className="dx-check mb-0">
                  <input
                    id={`spec-include-${row.key}`}
                    type="checkbox"
                    checked={specs.include[row.key] !== false}
                    onChange={(e) => setInclude(row.key, e.target.checked)}
                  />
                  <label htmlFor={`spec-include-${row.key}`} className="dx-bid-spec-label">
                    {row.label}
                    <small>{row.hint}</small>
                  </label>
                </div>
              </th>
              {specs.columns.map((col) => (
                <td key={col.id}>{cell(col, row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="dx-total-row">
            <th scope="row" className="dx-bid-spec-col">
              Line Total (N × CPI)
            </th>
            {specs.columns.map((col) => (
              <td key={col.id}>{formatUsd(lineTotal(col, specs))}</td>
            ))}
          </tr>
          <tr className="dx-total-row dx-bid-grand-total">
            <th scope="row" className="dx-bid-spec-col">
              Total Bid Value (USD)
            </th>
            <td colSpan={specs.columns.length}>{formatUsd(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
