// The bid's currency, chosen on the Specs tab with its exchange rate. Every amount of the bid is shown and typed in
// it: the matrix CPIs, fees, discounts and totals, the services, the rate card, the quote email, the Project tab and
// the orders. Amounts are stored in USD, the rate card's currency, and converted at the rate (see amountIn and
// amountFrom), so changing the currency or the rate converts every amount and going back to USD gives them back.
//
// Each helper takes anything with { currency, currencyOther, fxRate }: the specs, or an order form built from them.
//   currency       an ORDER_CURRENCIES code, USD by default
//   currencyOther  the currency when `currency` is CURRENCY_OTHERS, e.g. "AED"
//   fxRate         how much of the currency 1 USD buys; not used for USD
import { BASE_CURRENCY, CURRENCY_OTHERS, ORDER_CURRENCIES } from './constants';

const str = (v) => (v === null || v === undefined ? '' : String(v));

// The three fields as stored: no other currency unless "Others", no rate for USD.
export const currencyFields = (src = {}) => {
  const currency = str(src.currency).trim() || BASE_CURRENCY;
  return {
    currency,
    currencyOther: currency === CURRENCY_OTHERS ? str(src.currencyOther).trim() : '',
    fxRate: currency === BASE_CURRENCY ? '' : str(src.fxRate).trim(),
  };
};

// "USD", "INR" ... or what was typed for Others (a 3-letter code is upper-cased).
export const currencyCode = (src) => {
  if (src.currency !== CURRENCY_OTHERS) return src.currency || BASE_CURRENCY;
  const typed = str(src.currencyOther).trim();
  return /^[a-z]{3}$/i.test(typed) ? typed.toUpperCase() : typed;
};

// Currency per 1 USD; NaN until a valid rate is entered.
export const exchangeRate = (src) => {
  if (currencyCode(src) === BASE_CURRENCY) return 1;
  const rate = str(src.fxRate).trim() === '' ? NaN : Number(src.fxRate);
  return rate > 0 ? rate : NaN;
};

export const isForeign = (src) => currencyCode(src) !== BASE_CURRENCY;

// "1 USD = 83 INR"
export const rateLabel = (src) => `1 ${BASE_CURRENCY} = ${exchangeRate(src).toLocaleString('en-US', { maximumFractionDigits: 6 })} ${currencyCode(src)}`;

// Field errors: currency, currencyOther, fxRate.
export const currencyErrors = (src) => {
  const errors = {};
  if (!ORDER_CURRENCIES.some((c) => c.code === src.currency)) errors.currency = 'Choose a currency.';
  else if (!currencyCode(src)) errors.currencyOther = 'Enter the currency.';
  if (!Number.isFinite(exchangeRate(src))) errors.fxRate = 'Enter the exchange rate.';
  return errors;
};

const roundCents = (v) => Math.round(v * 100) / 100;

/**
 * A stored USD amount (a string, as typed) as it is shown in the currency at `rate`: to the cent, or as typed in
 * USD. '' stays '', and what is not a number is shown as it is, so the field still shows its error. '' when there
 * is no rate yet.
 */
export const amountIn = (stored, rate) => {
  const raw = str(stored).trim();
  if (raw === '' || !Number.isFinite(Number(raw))) return raw;
  if (!Number.isFinite(rate)) return '';
  const value = roundCents(Number(raw) * rate);
  return rate === 1 && value === Number(raw) ? raw : String(value);
};

// What is typed in the currency at `rate`, stored in USD at full precision (so it shows again exactly as typed).
export const amountFrom = (typed, rate) => {
  const raw = str(typed);
  if (raw.trim() === '' || rate === 1 || !Number.isFinite(Number(raw)) || !Number.isFinite(rate)) return raw;
  return String(Number(raw) / rate);
};
