// Raise Order rules shared by the Project tab and the mock API: methodology, the final N and CPI of each market,
// the order value they give, and the minimum order value with its approval.
//
// form = {
//   orderType,                         // methodology: an ORDER_TYPES code
//   methodology,                       // required when orderType is ORDER_TYPE_OTHERS
//   currency, currencyOther, fxRate,   // the bid's currency, from the specs (see currency.js and orderForm)
//   n: { [groupId:market]: string },   // final N typed over the bid's N
//   cpi: { [groupId:market]: string }, // final CPI typed over the bid's CPI, in the order currency
//   notes,                             // notes for the PM (optional)
// }
// `n` and `cpi` only hold what was typed: every other market keeps its bid N and its bid CPI (converted at fxRate).
import { BASE_CURRENCY, MIN_ORDER_VALUE_USD, ORDER_TYPE_OTHERS, ORDER_TYPES } from './constants';
import { currencyCode, currencyErrors, currencyFields, exchangeRate } from './currency';
import { formatMoney } from './format';
import { scopeRows, servicesTotal, specsTotal } from './specs';

export const lineKey = (groupId, code) => `${groupId}:${code}`;

const str = (v) => (v === null || v === undefined ? '' : String(v));
const num = (v) => (str(v).trim() === '' ? NaN : Number(v));

export const roundCents = (v) => Math.round(v * 100) / 100;

export const blankOrderForm = () => ({
  orderType: '',
  methodology: '',
  n: {},
  cpi: {},
  notes: '',
  // Expected gross margin (%), optional: it goes to the PM team in the New Order mail.
  gm: '',
});

// The order form with the currency and exchange rate chosen on the Specs tab: the order is in the bid's currency.
export const orderForm = (specs, form) => ({ ...form, ...currencyFields(specs) });

// The order's currency ("USD", "INR" ...) and how much of it 1 USD buys (NaN without a valid rate).
export const orderCurrency = currencyCode;
export const orderRate = exchangeRate;

/**
 * One line per market of each target group: the bid's N and CPI (`bidCpi` in the order currency, NaN without a
 * rate) and the final `n` / `cpi` as input values.
 */
export const orderLines = (specs, form) => {
  const rate = orderRate(form);
  return scopeRows(specs).flatMap((g) =>
    g.markets.map((m) => {
      const key = lineKey(g.id, m.code);
      const bidCpi = roundCents(m.cpi * rate);
      return {
        key,
        code: m.code,
        bidN: m.n,
        bidCpi,
        n: form.n?.[key] ?? (Number.isFinite(m.n) ? String(m.n) : ''),
        cpi: form.cpi?.[key] ?? (Number.isFinite(bidCpi) ? String(bidCpi) : ''),
      };
    }),
  );
};

/**
 * The specs as ordered, in the order currency: every market at its final N and CPI, with the bid's fees, flat
 * discounts and additional services converted. An overall N follows the final Ns.
 */
export const withOrderValues = (specs, form) => {
  const rate = orderRate(form);
  const lines = new Map(orderLines(specs, form).map((l) => [l.key, l]));
  const convert = (v) => (str(v).trim() === '' ? '' : String(roundCents(num(v) * rate)));
  const flatRows = new Set(specs.rows.filter((r) => r.type === 'fee' || r.type === 'discountAmount').map((r) => r.id));
  return {
    ...specs,
    columns: specs.columns.map((c) => {
      const markets = c.markets.map((m) => {
        const line = lines.get(lineKey(c.id, m.code));
        return { ...m, n: str(line.n).trim(), cpi: str(line.cpi).trim(), cpiManual: true };
      });
      return {
        ...c,
        markets,
        overallN: str(c.overallN).trim() ? String(markets.reduce((sum, m) => sum + (num(m.n) || 0), 0)) : '',
        custom: Object.fromEntries(Object.entries(c.custom || {}).map(([id, v]) => [id, flatRows.has(id) ? convert(v) : v])),
      };
    }),
    services: (specs.services || []).map((s) => ({ ...s, cost: convert(s.cost) })),
  };
};

/**
 * The specs priced in their own currency, as every view of the bid shows them (matrix, services, rate card, quote
 * email, Project tab, bid list): each CPI (from the rate card or typed), fee, flat discount and service converted
 * at the exchange rate and rounded to the cent, so every total is the sum of the amounts shown. USD specs are
 * rounded the same way. null while the currency or its rate is missing: nothing can be priced then.
 */
export const specsInCurrency = (specs) =>
  currencyCode(specs) && Number.isFinite(exchangeRate(specs)) ? withOrderValues(specs, currencyFields(specs)) : null;

// The bid value (sample cost plus additional services) in the bid's currency; NaN while it cannot be priced.
export const bidTotal = (specs) => {
  const priced = specsInCurrency(specs);
  return priced ? roundCents(specsTotal(priced)) : NaN;
};

// A USD amount (the minimum order value, an approval) shown in the bid's currency with the USD it is:
// "₹12,450.00 ($150.00)". `src` is the specs or an order form; USD, or no rate yet, gives "$150.00".
export const usdInCurrency = (src, usd) => {
  const code = currencyCode(src);
  const rate = exchangeRate(src);
  if (code === BASE_CURRENCY || !code || !Number.isFinite(rate)) return formatMoney(usd, BASE_CURRENCY);
  return `${formatMoney(roundCents(usd * rate), code)} (${formatMoney(usd, BASE_CURRENCY)})`;
};

// "₹705,500.00", or "INR —" while there is no exchange rate.
export const formatBidTotal = (specs) => {
  const total = bidTotal(specs);
  return Number.isFinite(total) ? formatMoney(total, currencyCode(specs)) : `${currencyCode(specs) || BASE_CURRENCY} —`;
};

/**
 * What the order is worth in its currency (`value`, of which `services` are the additional services), the same at
 * the bid's N and CPI (`bidValue`), and in USD (`valueUsd`), which the minimum order value is checked against.
 */
export const orderPricing = (specs, form) => {
  const rate = orderRate(form);
  const ordered = withOrderValues(specs, form);
  const value = roundCents(specsTotal(ordered));
  return {
    currency: orderCurrency(form),
    rate,
    value,
    valueUsd: roundCents(value / rate),
    services: roundCents(servicesTotal(ordered)),
    bidValue: roundCents(specsTotal(withOrderValues(specs, { ...form, n: {}, cpi: {} }))),
  };
};

/**
 * Field errors of the Raise Order form: orderType, methodology, currency, currencyOther, fxRate, gm, and 'n:<key>' /
 * 'cpi:<key>' for each market. The minimum order value is checked separately (see approvalState), because it can
 * be approved.
 */
export const validateOrderForm = (specs, form) => {
  const errors = {};
  if (!ORDER_TYPES.some((t) => t.code === form.orderType)) errors.orderType = 'Choose a methodology.';
  else if (form.orderType === ORDER_TYPE_OTHERS && !str(form.methodology).trim()) errors.methodology = 'Enter the methodology.';

  Object.assign(errors, currencyErrors(form));
  if (str(form.gm).trim() !== '') {
    const gm = num(form.gm);
    if (!Number.isFinite(gm) || gm < 0 || gm > 100) errors.gm = 'A percentage, 0–100';
  }

  orderLines(specs, form).forEach((l) => {
    const n = num(l.n);
    if (Number.isNaN(n)) errors[`n:${l.key}`] = 'Enter N';
    else if (!Number.isInteger(n) || n < 1 || n > 100000) errors[`n:${l.key}`] = 'Whole number, 1–100,000';
    if (str(l.cpi).trim()) {
      if (!(num(l.cpi) > 0)) errors[`cpi:${l.key}`] = 'Must be more than 0';
    } else if (!errors.fxRate) {
      // Without a rate the CPIs cannot be filled in from the bid: only the rate is reported then.
      errors[`cpi:${l.key}`] = 'Enter the final CPI';
    }
  });
  return errors;
};

// Whether the order value can be worked out: a valid rate, and N and CPI for every market.
export const isPriced = (errors) => !Object.keys(errors).some((k) => k === 'fxRate' || k.startsWith('n:') || k.startsWith('cpi:'));

export const belowMinimum = (valueUsd) => valueUsd < MIN_ORDER_VALUE_USD;

/**
 * Where an order below the minimum stands with its approval (bid.orderApproval). Values are in USD.
 * - 'not-needed': the order value meets the minimum
 * - 'none': no request yet (or the last one was withdrawn)
 * - 'pending' / 'rejected': the request is waiting / was turned down
 * - 'approved': approved for this value (an approval covers its amount or more)
 * - 'outdated': approved for a higher amount than the order value now is, so it needs a new request
 */
export const approvalState = (approval, valueUsd) => {
  if (!belowMinimum(valueUsd)) return 'not-needed';
  if (!approval) return 'none';
  if (approval.status === 'approved') return valueUsd + 0.005 >= approval.amount ? 'approved' : 'outdated';
  return approval.status;
};

export const canRaiseAtValue = (approval, valueUsd) => ['not-needed', 'approved'].includes(approvalState(approval, valueUsd));
