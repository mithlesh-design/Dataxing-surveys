import { BASE_CURRENCY, CURRENCY_OTHERS, ORDER_CURRENCIES } from '../constants';
import { currencyCode, isForeign, rateLabel } from '../currency';
import { formatMoney, formatUsd } from '../format';
import { bidTotal } from '../raiseOrder';
import { quotedServices, specsTotal } from '../specs';

function FieldError({ message }) {
  return message ? <div className="invalid-feedback d-block">{message}</div> : null;
}

/**
 * Currency of the bid on the Specs tab: the currency, the other currency's name for "Others", and the exchange
 * rate from USD for any currency but USD. `value` is the specs draft and `onChange` takes a patch of it; changing
 * the currency clears the rate, as a rate for one currency does not apply to another.
 */
export function CurrencyControls({ value, errors = {}, onChange, disabled = false }) {
  const code = currencyCode(value);
  // One group, so the rate stays next to its currency when the controls wrap.
  return (
    <div className="d-flex flex-wrap align-items-start dx-bid-currency-group" role="group" aria-label="Currency">
      <div>
        <label htmlFor="spec-currency" className="dx-mini-label d-block mb-0">
          Currency
        </label>
        <select
          id="spec-currency"
          className={`form-control form-control-sm dx-bid-currency-input ${errors.currency ? 'is-invalid' : ''}`}
          value={value.currency}
          onChange={(e) => onChange({ currency: e.target.value, currencyOther: '', fxRate: '' })}
          disabled={disabled}
        >
          {ORDER_CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        <FieldError message={errors.currency} />
      </div>
      {value.currency === CURRENCY_OTHERS ? (
        <div>
          <label htmlFor="spec-currency-other" className="dx-mini-label d-block mb-0">
            Other currency
          </label>
          <input
            id="spec-currency-other"
            className={`form-control form-control-sm dx-bid-currency-input ${errors.currencyOther ? 'is-invalid' : ''}`}
            placeholder="e.g. AED"
            maxLength={20}
            value={value.currencyOther}
            onChange={(e) => onChange({ currencyOther: e.target.value })}
            disabled={disabled}
          />
          <FieldError message={errors.currencyOther} />
        </div>
      ) : null}
      {value.currency !== BASE_CURRENCY ? (
        <div>
          <label htmlFor="spec-fx" className="dx-mini-label d-block mb-0">
            Exchange rate
          </label>
          <div className="input-group input-group-sm dx-bid-fx-input">
            <div className="input-group-prepend">
              <span className="input-group-text">1 USD =</span>
            </div>
            <input
              id="spec-fx"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              className={`form-control ${errors.fxRate ? 'is-invalid' : ''}`}
              placeholder="e.g. 83.5"
              value={value.fxRate}
              onChange={(e) => onChange({ fxRate: e.target.value })}
              disabled={disabled}
            />
            <div className="input-group-append">
              <span className="input-group-text">{code || '—'}</span>
            </div>
          </div>
          <FieldError message={errors.fxRate} />
        </div>
      ) : null}
    </div>
  );
}

// The bid value in the currency, with the exchange rate and what it is in USD, the rate card's currency.
export function CurrencySummary({ specs }) {
  // Named as in the tables below: the matrix's Total Bid Value, or the services table's Grand Total.
  const label = quotedServices(specs).length ? 'Grand Total' : 'Total Bid Value';
  const code = currencyCode(specs);
  const total = bidTotal(specs);
  const rated = Number.isFinite(total);
  if (!isForeign(specs)) {
    return (
      <div className="dx-bid-fx-summary" aria-live="polite">
        <dl>
          <div className="dx-bid-fx-summary-main">
            <dt>{label} (USD)</dt>
            <dd>{formatUsd(total)}</dd>
          </div>
        </dl>
      </div>
    );
  }
  return (
    <div className="dx-bid-fx-summary" aria-live="polite">
      <dl>
        <div className="dx-bid-fx-summary-main">
          <dt>{code ? `${label} (${code})` : label}</dt>
          <dd>{rated ? formatMoney(total, code) : '—'}</dd>
        </div>
        <div>
          <dt>Exchange rate</dt>
          <dd>{rated ? rateLabel(specs) : '—'}</dd>
        </div>
        <div>
          <dt>In USD</dt>
          <dd>{formatUsd(specsTotal(specs))}</dd>
        </div>
      </dl>
      {rated ? null : (
        <p className="dx-bid-fx-summary-note">
          {code ? `Enter the exchange rate to price the bid in ${code}.` : 'Enter the currency and its exchange rate.'}
        </p>
      )}
    </div>
  );
}

/**
 * The currency part of the Specs settings card, under its explanation: the currency and its exchange rate on the
 * left, the bid value in it on the right. Every amount on the tab follows it.
 */
export default function CurrencySection({ specs, errors, onChange, disabled }) {
  const code = currencyCode(specs) || 'this currency';
  return (
    <div className="dx-bid-currency-section">
      <div className="d-flex flex-wrap align-items-start justify-content-between dx-bid-currency-row">
        <div className="dx-bid-currency-main">
          <CurrencyControls value={specs} errors={errors} onChange={onChange} disabled={disabled} />
          <small className="text-muted d-block mt-1">
            {isForeign(specs)
              ? `CPIs, fees, discounts, services and totals are in ${code}, converted from the USD rate card at the exchange rate. The quote email, the project and the orders are in ${code} too.`
              : 'CPIs, fees, discounts, services and totals are in USD, the rate card currency. Choose another currency to price the bid, its quote email, project and orders in it.'}
          </small>
        </div>
        <CurrencySummary specs={specs} />
      </div>
    </div>
  );
}
