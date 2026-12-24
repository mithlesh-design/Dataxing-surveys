import Select from 'react-select';
import { COUNTRIES, countryName } from '../../data/constants';
import { selectPortalProps, selectStyles } from '../../components/ui/FormBits';
import { amountIn, currencyCode, exchangeRate } from '../currency';
import { currencyPrefix, formatMoney } from '../format';
import { specsInCurrency } from '../raiseOrder';
import AutoTextarea from './AutoTextarea';
import MoneyInput from './MoneyInput';
import SegmentChecks from './SegmentChecks';
import {
  SPEC_ROWS,
  allocatedN,
  customRowType,
  hasPricingRows,
  lineTotal,
  newMarket,
  quotedServices,
  rateFor,
  rowTypeName,
  sampleTotal,
  subtotal,
  withOverallSplit,
} from '../specs';

const MARKET_OPTIONS = COUNTRIES.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` }));
const OPTION_BY_CODE = Object.fromEntries(MARKET_OPTIONS.map((o) => [o.value, o]));

const NUMBER_FIELDS = {
  loi: { min: 1, step: 1, suffix: 'min', placeholder: 'e.g. 15' },
  ir: { min: 0, step: 'any', suffix: '%', placeholder: 'e.g. 40' },
  n: { min: 1, step: 1, suffix: '', placeholder: 'e.g. 500' },
  overallN: { min: 1, step: 1, suffix: '', placeholder: 'e.g. 1000' },
};

// Input settings per custom row type. Amounts (`money`) are typed in the bid's currency, with its symbol before.
const CUSTOM_FIELDS = {
  text: { type: 'text', placeholder: 'e.g. 50/50 gender' },
  number: { type: 'number', step: 'any', placeholder: 'e.g. 25' },
  fee: { type: 'number', min: 0, step: '0.01', money: true, sign: '', placeholder: 'e.g. 250' },
  discountAmount: { type: 'number', min: 0, step: '0.01', money: true, sign: '−', placeholder: 'e.g. 100' },
  discountPercent: { type: 'number', min: 0, max: 100, step: 'any', suffix: '%', placeholder: 'e.g. 10' },
};

// react-select sized like the matrix's small inputs; the arrow keeps the same inset as the text.
const marketSelectStyles = (hasError) => {
  const base = selectStyles(hasError);
  return {
    ...base,
    control: (b, s) => ({ ...base.control(b, s), minHeight: 31, fontSize: 14 }),
    dropdownIndicator: (b) => ({ ...b, padding: '4px 8px' }),
    multiValueLabel: (b) => ({ ...b, fontSize: 12, fontWeight: 700 }),
  };
};

// Markets picked across all target groups, in the order they were first picked.
const marketsInUse = (columns) => {
  const codes = [];
  columns.forEach((c) => c.markets.forEach((m) => !codes.includes(m.code) && codes.push(m.code)));
  return codes;
};

function CellError({ message }) {
  return message ? <div className="invalid-feedback d-block">{message}</div> : null;
}

// Row heading with its "include in the quote" tick box. `checkable` false keeps the spacing without a box.
function RowHead({ id, label, hint, checked, onCheck, checkable = true, className = '' }) {
  return (
    <th scope="row" className={`dx-bid-spec-col ${className}`}>
      {checkable ? (
        <div className="dx-check mb-0">
          <input id={id} type="checkbox" checked={checked} onChange={(e) => onCheck(e.target.checked)} />
          <label htmlFor={id} className="dx-bid-spec-label">
            {label}
            <small>{hint}</small>
          </label>
        </div>
      ) : (
        <div className="dx-bid-spec-label dx-bid-spec-label-plain">
          {label}
          <small>{hint}</small>
        </div>
      )}
    </th>
  );
}

/**
 * Editable feasibility / pricing matrix: one column per target group.
 * Audience (B2B / B2C / both), LOI, IR, markets and an optional overall N are set per target group. Each selected market adds its own N and CPI rows; CPI is
 * suggested from the assigned rate card until it is typed over. With "Overall N" ticked the market N are split from
 * the overall N and shown read-only. Custom rows ("Add Row") follow, then totals.
 * Every amount (CPI, fee, discount, totals) is shown and typed in the bid's currency, converted from USD at its
 * exchange rate; without a rate the amounts are off until it is entered.
 */
export default function SpecsMatrix({ specs, onChange, errors, onRemoveColumn, onRemoveRow, disabled = false }) {
  // A group with "Overall N" ticked has its market N split again on every change (overall N, markets added or removed).
  const setColumn = (id, patch) =>
    onChange({ ...specs, columns: specs.columns.map((c) => (c.id === id ? withOverallSplit({ ...c, ...patch }) : c)) });
  const setMarket = (col, code, patch) => setColumn(col.id, { markets: col.markets.map((m) => (m.code === code ? { ...m, ...patch } : m)) });
  const setCustom = (col, rowId, value) => setColumn(col.id, { custom: { ...col.custom, [rowId]: value } });
  const setRow = (id, patch) => onChange({ ...specs, rows: specs.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const setInclude = (key, value) => onChange({ ...specs, include: { ...specs.include, [key]: value } });
  const err = (col, key) => errors[col.id]?.[key] || '';

  // Keeps N / CPI already entered for markets that stay selected.
  const setMarkets = (col, codes) =>
    setColumn(col.id, { markets: codes.map((code) => col.markets.find((m) => m.code === code) || newMarket(code)) });

  const markets = marketsInUse(specs.columns);
  const pricing = hasPricingRows(specs);
  const single = specs.columns.length <= 1;
  const colCount = specs.columns.length;

  // The bid's currency: amounts are typed in it, and the totals are those of the specs priced in it.
  const currency = currencyCode(specs);
  const rate = currency ? exchangeRate(specs) : NaN;
  const priced = specsInCurrency(specs);
  const symbol = currencyPrefix(currency).trim() || '—';
  const money = (v) => (priced ? formatMoney(v, currency) : '—');
  const pricedColumn = (col) => priced.columns.find((c) => c.id === col.id);
  const columnTotal = (col, fn) => (priced ? money(fn(pricedColumn(col), priced)) : '—');
  const noRate = currency ? `Enter the exchange rate to price in ${currency}` : 'Enter the currency and its exchange rate';

  // `off` disables the input; `auto` shows a value worked out by the matrix, read-only.
  const numberInput = ({ value, onValue, field, label, message, off = false, auto = false }) => {
    const cfg = NUMBER_FIELDS[field];
    return (
      <>
        <div className="input-group input-group-sm">
          <input
            type="number"
            inputMode="decimal"
            min={cfg.min}
            step={cfg.step}
            className={`form-control ${auto ? 'dx-bid-auto-n' : ''} ${message ? 'is-invalid' : ''}`}
            placeholder={off ? '—' : auto ? '' : cfg.placeholder}
            value={value}
            onChange={(e) => onValue(e.target.value)}
            disabled={off}
            readOnly={auto}
            tabIndex={auto ? -1 : undefined}
            aria-label={label}
          />
          {auto ? (
            <div className="input-group-append">
              <span className="input-group-text dx-bid-auto-tag" title="Split evenly from the Overall N">
                Auto
              </span>
            </div>
          ) : cfg.suffix ? (
            <div className="input-group-append">
              <span className="input-group-text">{cfg.suffix}</span>
            </div>
          ) : null}
        </div>
        <CellError message={message} />
      </>
    );
  };

  const cpiCell = (col, market) => {
    const card = rateFor(col, specs);
    const suggested = card ? card.cpi : null;
    const message = err(col, `cpi:${market.code}`);
    const value = market.cpiManual ? market.cpi : suggested === null ? '' : String(suggested);
    let hint;
    if (!priced) hint = noRate;
    else if (market.cpiManual) {
      hint = (
        <>
          Manual override
          {suggested !== null ? (
            <>
              {' · '}
              <button type="button" className="btn btn-link p-0 dx-bid-cpi-reset" onClick={() => setMarket(col, market.code, { cpi: '', cpiManual: false })}>
                use rate card ({money(Number(amountIn(String(suggested), rate)))})
              </button>
            </>
          ) : null}
        </>
      );
    } else if (card) hint = col.segments.length > 1 ? `From rate card (${card.segment} rate, the higher one)` : 'From rate card';
    else if (col.loi && col.ir) hint = 'Outside the rate card, enter a CPI';
    else hint = 'Enter LOI and IR for a suggestion';
    return (
      <>
        <div className="input-group input-group-sm">
          <div className="input-group-prepend">
            <span className="input-group-text">{symbol}</span>
          </div>
          <MoneyInput
            min={0}
            step="0.01"
            className={`form-control dx-bid-cpi-input ${message ? 'is-invalid' : ''}`}
            placeholder="—"
            value={value}
            rate={rate}
            onValue={(cpi) => setMarket(col, market.code, { cpi, cpiManual: true })}
            aria-label={`CPI (${currency || 'currency'}) in ${countryName(market.code)} for ${col.label || 'target group'}`}
          />
        </div>
        <CellError message={message} />
        <div className="dx-bid-cpi-hint">{hint}</div>
      </>
    );
  };

  const segmentsCell = (col) => (
    <>
      <SegmentChecks
        id={`spec-segments-${col.id}`}
        value={col.segments}
        onChange={(segments) => setColumn(col.id, { segments })}
        disabled={disabled}
        label={`Target audience of ${col.label || 'target group'}`}
      />
      <CellError message={err(col, 'segments')} />
    </>
  );

  // "Overall N" check box and field. Ticked, the overall N is split evenly over the markets (starting from their
  // current total); unticked, the field is off and each market takes its own N again.
  const overallCell = (col) => {
    const on = Boolean(col.useOverallN);
    const name = col.label || 'target group';
    const count = col.markets.length;
    const total = allocatedN(col);
    const message = on ? err(col, 'overallN') : '';
    const toggle = (checked) =>
      setColumn(col.id, checked ? { useOverallN: true, overallN: total ? String(total) : '' } : { useOverallN: false, overallN: '' });
    let hint;
    if (on) hint = count ? `Split evenly over ${count} market${count === 1 ? '' : 's'}` : 'Select markets to split it over';
    else hint = total ? `Markets total ${total.toLocaleString('en-US')}` : 'Or enter the N of each market';
    return (
      <>
        <div className="dx-check dx-bid-overall-check">
          <input id={`spec-overall-${col.id}`} type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} aria-label={`Overall N for ${name}`} />
          <label htmlFor={`spec-overall-${col.id}`}>Overall N</label>
        </div>
        {numberInput({
          value: on ? col.overallN : '',
          onValue: (v) => setColumn(col.id, { overallN: v }),
          field: 'overallN',
          label: `Overall N value for ${name}`,
          message,
          off: !on,
        })}
        {message ? null : <div className="dx-bid-cpi-hint">{hint}</div>}
      </>
    );
  };

  const marketsCell = (col) => {
    const message = err(col, 'markets');
    return (
      <>
        <Select
          isMulti
          inputId={`spec-markets-${col.id}`}
          aria-label={`Markets for ${col.label || 'target group'}`}
          options={MARKET_OPTIONS}
          value={col.markets.map((m) => OPTION_BY_CODE[m.code] || { value: m.code, label: m.code })}
          onChange={(selected) => setMarkets(col, (selected || []).map((o) => o.value))}
          formatOptionLabel={(o, { context }) => (context === 'value' ? o.value : o.label)}
          placeholder="Select markets…"
          noOptionsMessage={() => 'No matching country'}
          closeMenuOnSelect={false}
          isClearable={false}
          isDisabled={disabled}
          styles={marketSelectStyles(Boolean(message))}
          {...selectPortalProps}
        />
        <CellError message={message} />
      </>
    );
  };

  const customCell = (col, row) => {
    const cfg = CUSTOM_FIELDS[row.type];
    const message = err(col, `row:${row.id}`);
    const label = `${row.label || rowTypeName(row.type, currency)} for ${col.label || 'target group'}`;
    // Text rows take any amount of text and grow as it is typed.
    if (cfg.type === 'text') {
      return (
        <>
          <AutoTextarea
            className={`form-control form-control-sm dx-bid-text-cell ${message ? 'is-invalid' : ''}`}
            placeholder={cfg.placeholder}
            value={col.custom?.[row.id] ?? ''}
            onChange={(e) => setCustom(col, row.id, e.target.value)}
            aria-label={label}
          />
          <CellError message={message} />
        </>
      );
    }
    return (
      <>
        <div className="input-group input-group-sm">
          {cfg.money ? (
            <div className="input-group-prepend">
              <span className="input-group-text">{`${cfg.sign}${symbol}`}</span>
            </div>
          ) : null}
          {cfg.money ? (
            <MoneyInput
              min={cfg.min}
              step={cfg.step}
              className={`form-control ${message ? 'is-invalid' : ''}`}
              placeholder={cfg.placeholder}
              value={col.custom?.[row.id] ?? ''}
              rate={rate}
              onValue={(v) => setCustom(col, row.id, v)}
              aria-label={label}
            />
          ) : (
            <input
              type={cfg.type}
              inputMode={cfg.type === 'number' ? 'decimal' : undefined}
              min={cfg.min}
              max={cfg.max}
              step={cfg.step}
              className={`form-control ${message ? 'is-invalid' : ''}`}
              placeholder={cfg.placeholder}
              value={col.custom?.[row.id] ?? ''}
              onChange={(e) => setCustom(col, row.id, e.target.value)}
              aria-label={label}
            />
          )}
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

  const customRowHead = (row) => {
    const t = { ...customRowType(row.type), name: rowTypeName(row.type, currency) };
    const labelError = errors[`row:${row.id}`]?.label || '';
    return (
      <th scope="row" className="dx-bid-spec-col">
        <div className="dx-bid-custom-head">
          {t.pricing ? (
            <span className="dx-bid-custom-tick" aria-hidden="true" />
          ) : (
            <input
              type="checkbox"
              className="dx-bid-custom-check"
              checked={row.include}
              onChange={(e) => setRow(row.id, { include: e.target.checked })}
              aria-label={`Include ${row.label || 'this row'} in the quote`}
            />
          )}
          <div className="dx-bid-custom-main">
            <input
              className={`form-control form-control-sm dx-bid-custom-label ${labelError ? 'is-invalid' : ''}`}
              value={row.label}
              onChange={(e) => setRow(row.id, { label: e.target.value })}
              aria-label={`Name of the ${t.name} row`}
            />
            <small className="dx-bid-custom-type">{t.pricing ? `${t.name} · always in the quote` : t.name}</small>
            <CellError message={labelError} />
          </div>
          <button
            type="button"
            className="close dx-bid-col-remove"
            onClick={() => onRemoveRow(row)}
            title="Remove row"
            aria-label={`Remove the ${row.label || t.name} row`}
          >
            <span aria-hidden="true">&times;</span>
          </button>
        </div>
      </th>
    );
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
          <tr>
            <RowHead label={SPEC_ROWS.segments.label} hint={SPEC_ROWS.segments.hint} checkable={false} />
            {specs.columns.map((col) => (
              <td key={col.id}>{segmentsCell(col)}</td>
            ))}
          </tr>
          {['loi', 'ir'].map((key) => (
            <tr key={key}>
              <RowHead
                id={`spec-include-${key}`}
                label={SPEC_ROWS[key].label}
                hint={SPEC_ROWS[key].hint}
                checked={specs.include[key] !== false}
                onCheck={(v) => setInclude(key, v)}
              />
              {specs.columns.map((col) => (
                <td key={col.id}>
                  {numberInput({
                    value: col[key],
                    onValue: (v) => setColumn(col.id, { [key]: v }),
                    field: key,
                    label: `${SPEC_ROWS[key].label} for ${col.label || 'target group'}`,
                    message: err(col, key),
                  })}
                </td>
              ))}
            </tr>
          ))}

          <tr className="dx-bid-market-row">
            <RowHead
              id="spec-include-market"
              label={SPEC_ROWS.market.label}
              hint={SPEC_ROWS.market.hint}
              checked={specs.include.market !== false}
              onCheck={(v) => setInclude('market', v)}
            />
            {specs.columns.map((col) => (
              <td key={col.id}>{marketsCell(col)}</td>
            ))}
          </tr>

          <tr>
            <RowHead label={SPEC_ROWS.overallN.label} hint={SPEC_ROWS.overallN.hint} checkable={false} />
            {specs.columns.map((col) => (
              <td key={col.id}>{overallCell(col)}</td>
            ))}
          </tr>

          {markets.length === 0 ? (
            <tr>
              <td colSpan={colCount + 1} className="dx-bid-market-empty">
                Select markets in the Mkt row. Each market gets its own N and CPI.
              </td>
            </tr>
          ) : null}

          {markets.map((code, index) => {
            const first = index === 0;
            return [
              <tr key={`${code}-head`} className="dx-bid-market-head">
                <th scope="rowgroup" colSpan={colCount + 1}>
                  <span className="dx-bid-market-code">{code}</span> {countryName(code)}
                </th>
              </tr>,
              <tr key={`${code}-n`}>
                <RowHead
                  id="spec-include-n"
                  label={SPEC_ROWS.n.label}
                  hint={first ? SPEC_ROWS.n.hint : `Sample size in ${code}`}
                  checked={specs.include.n !== false}
                  onCheck={(v) => setInclude('n', v)}
                  checkable={first}
                />
                {specs.columns.map((col) => {
                  const market = col.markets.find((m) => m.code === code);
                  if (!market) {
                    return (
                      <td key={col.id} rowSpan={2} className="dx-bid-market-missing">
                        <span>Not in this target group</span>
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0"
                          onClick={() => setMarkets(col, [...col.markets.map((m) => m.code), code])}
                        >
                          + Add {code}
                        </button>
                      </td>
                    );
                  }
                  const auto = Boolean(col.useOverallN);
                  return (
                    <td key={col.id}>
                      {numberInput({
                        value: market.n,
                        onValue: (v) => setMarket(col, code, { n: v }),
                        field: 'n',
                        label: `N in ${countryName(code)} for ${col.label || 'target group'}${auto ? ', split from the Overall N' : ''}`,
                        message: err(col, `n:${code}`),
                        auto,
                      })}
                    </td>
                  );
                })}
              </tr>,
              <tr key={`${code}-cpi`} className="dx-bid-cpi-row">
                <RowHead
                  id="spec-include-cpi"
                  label={SPEC_ROWS.cpi.label}
                  hint={first ? `${SPEC_ROWS.cpi.hint} (${currency || '—'})` : `Cost per interview in ${code}`}
                  checked={specs.include.cpi !== false}
                  onCheck={(v) => setInclude('cpi', v)}
                  checkable={first}
                />
                {specs.columns.map((col) => {
                  const market = col.markets.find((m) => m.code === code);
                  return market ? <td key={col.id}>{cpiCell(col, market)}</td> : null;
                })}
              </tr>,
            ];
          })}

          {specs.rows.length ? (
            <tr className="dx-bid-market-head">
              <th scope="rowgroup" colSpan={colCount + 1}>
                Additional rows
              </th>
            </tr>
          ) : null}
          {specs.rows.map((row) => (
            <tr key={row.id} className={customRowType(row.type).pricing ? 'dx-bid-pricing-row' : ''}>
              {customRowHead(row)}
              {specs.columns.map((col) => (
                <td key={col.id}>{customCell(col, row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {pricing ? (
            <tr className="dx-total-row">
              <th scope="row" className="dx-bid-spec-col">
                Subtotal (N × CPI)
              </th>
              {specs.columns.map((col) => (
                <td key={col.id}>{columnTotal(col, subtotal)}</td>
              ))}
            </tr>
          ) : null}
          <tr className="dx-total-row">
            <th scope="row" className="dx-bid-spec-col">
              {pricing ? 'Line Total (after fees & discounts)' : 'Line Total (N × CPI)'}
            </th>
            {specs.columns.map((col) => (
              <td key={col.id}>{columnTotal(col, lineTotal)}</td>
            ))}
          </tr>
          <tr className="dx-total-row dx-bid-grand-total">
            <th scope="row" className="dx-bid-spec-col">
              {quotedServices(specs).length ? 'Sample Total' : 'Total Bid Value'} ({currency || '—'})
            </th>
            <td colSpan={colCount}>{priced ? money(sampleTotal(priced)) : <span className="dx-bid-cpi-hint">{noRate}</span>}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
