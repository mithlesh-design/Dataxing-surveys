// Raise Order rules shared by the Project tab and the mock API: order type / methodology, the Final CPI of each
// market, GM, the order value they give, and the minimum order value with its approval.
//
// form = {
//   orderType,                       // ORDER_TYPES code
//   methodology,                     // required when orderType is ORDER_TYPE_OTHERS
//   finalCpi: { [groupId:market]: string }, // starts at the bid CPI of each market
//   gm,                              // gross margin, %
//   notes,                           // notes for the PM (optional)
// }
import { MIN_ORDER_VALUE_USD, ORDER_TYPE_OTHERS, ORDER_TYPES } from './constants';
import { scopeRows, specsTotal } from './specs';

export const finalCpiKey = (groupId, code) => `${groupId}:${code}`;

const str = (v) => (v === null || v === undefined ? '' : String(v));
const num = (v) => (str(v).trim() === '' ? NaN : Number(v));

export const roundCents = (v) => Math.round(v * 100) / 100;

// Final CPI inputs start at the bid CPI of each market (to the cent).
export const defaultFinalCpis = (specs) =>
  Object.fromEntries(
    scopeRows(specs).flatMap((g) => g.markets.map((m) => [finalCpiKey(g.id, m.code), Number.isFinite(m.cpi) ? String(roundCents(m.cpi)) : ''])),
  );

export const blankOrderForm = (specs) => ({ orderType: '', methodology: '', finalCpi: defaultFinalCpis(specs), gm: '', notes: '' });

// The specs with every market priced at its Final CPI (a missing or invalid Final CPI counts as no price).
export const withFinalCpis = (specs, finalCpi = {}) => ({
  ...specs,
  columns: specs.columns.map((c) => ({
    ...c,
    markets: c.markets.map((m) => ({ ...m, cpi: str(finalCpi[finalCpiKey(c.id, m.code)]).trim(), cpiManual: true })),
  })),
});

/**
 * What the order is worth: the sample at the Final CPIs (with the bid's fees and discounts) plus the additional
 * services. `bidValue` is the same at the bid CPIs; `gmAmount` is the GM share of the order value (null until a
 * valid GM is entered).
 */
export const orderPricing = (specs, form) => {
  const value = roundCents(specsTotal(withFinalCpis(specs, form.finalCpi)));
  const gm = num(form.gm);
  const validGm = Number.isFinite(gm) && gm >= 0 && gm <= 100;
  return {
    value,
    bidValue: roundCents(specsTotal(specs)),
    gmPercent: validGm ? gm : null,
    gmAmount: validGm ? roundCents((value * gm) / 100) : null,
  };
};

/**
 * Field errors of the Raise Order form: orderType, methodology, gm and 'cpi:<groupId:market>' for each Final CPI.
 * The minimum order value is checked separately (see approvalState), because it can be approved.
 */
export const validateOrderForm = (specs, form) => {
  const errors = {};
  if (!ORDER_TYPES.some((t) => t.code === form.orderType)) errors.orderType = 'Choose an order type.';
  else if (form.orderType === ORDER_TYPE_OTHERS && !str(form.methodology).trim()) errors.methodology = 'Enter the methodology details.';
  scopeRows(specs).forEach((g) =>
    g.markets.forEach((m) => {
      const key = finalCpiKey(g.id, m.code);
      const raw = str(form.finalCpi?.[key]).trim();
      if (!raw) errors[`cpi:${key}`] = 'Enter the final CPI';
      else if (!(num(raw) > 0)) errors[`cpi:${key}`] = 'Must be more than 0';
    }),
  );
  const gm = str(form.gm).trim();
  if (!gm) errors.gm = 'Enter the GM %.';
  else if (!(num(gm) >= 0 && num(gm) <= 100)) errors.gm = 'GM must be between 0 and 100%.';
  return errors;
};

export const belowMinimum = (value) => value < MIN_ORDER_VALUE_USD;

/**
 * Where an order below the minimum stands with its approval (bid.orderApproval):
 * - 'not-needed': the order value meets the minimum
 * - 'none': no request yet (or the last one was withdrawn)
 * - 'pending' / 'rejected': the request is waiting / was turned down
 * - 'approved': approved for this value (an approval covers its amount or more)
 * - 'outdated': approved for a higher amount than the order value now is, so it needs a new request
 */
export const approvalState = (approval, value) => {
  if (!belowMinimum(value)) return 'not-needed';
  if (!approval) return 'none';
  if (approval.status === 'approved') return value + 0.005 >= approval.amount ? 'approved' : 'outdated';
  return approval.status;
};

export const canRaiseAtValue = (approval, value) => ['not-needed', 'approved'].includes(approvalState(approval, value));
