// Specs (feasibility / pricing matrix) helpers: shape, CPI suggestion, totals, validation and quote text.
// A specs object is { segment, rateCardId, include: { [rowKey]: bool }, columns: [targetGroup] }.
import { uuid } from '../utils/ids';
import { countryName } from '../data/constants';
import { DEFAULT_RATE_CARD, suggestCpi } from './rateCards';
import { MAX_TARGET_GROUPS, SEGMENTS } from './constants';
import { formatUsd } from './format';

export const SPEC_ROWS = [
  { key: 'n', label: 'N', hint: 'Sample size (completes)' },
  { key: 'loi', label: 'LOI', hint: 'Length of interview (min)' },
  { key: 'ir', label: 'IR', hint: 'Incidence rate (%)' },
  { key: 'cpi', label: 'CPI', hint: 'Cost per interview (USD)' },
  { key: 'market', label: 'Mkt', hint: 'Market' },
];

export const DEFAULT_INCLUDE = { n: true, loi: true, ir: true, cpi: true, market: true };

export const newTargetGroup = (index, values = {}) => ({
  id: uuid(),
  label: `Client / Aud ${index}`,
  n: '',
  loi: '',
  ir: '',
  cpi: '',
  cpiManual: false,
  market: '',
  ...values,
});

export const emptySpecs = () => ({ rateCardId: DEFAULT_RATE_CARD, include: { ...DEFAULT_INCLUDE }, columns: [newTargetGroup(1)] });

const str = (v) => (v === null || v === undefined ? '' : String(v));

// Inputs are edited as strings; a CPI is only stored when it was entered by hand.
export const normalizeColumn = (c) => ({
  id: c.id,
  label: str(c.label),
  n: str(c.n),
  loi: str(c.loi),
  ir: str(c.ir),
  cpi: c.cpiManual ? str(c.cpi) : '',
  cpiManual: Boolean(c.cpiManual),
  market: str(c.market),
});

// Editable specs for a bid (the bid's segment is edited together with its specs).
export const specsFromBid = (bid) => ({
  segment: bid.segment,
  rateCardId: bid.specs?.rateCardId || DEFAULT_RATE_CARD,
  include: { ...DEFAULT_INCLUDE, ...(bid.specs?.include || {}) },
  columns: (bid.specs?.columns || []).map(normalizeColumn),
});

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

export const suggestedCpiFor = (col, specs) => suggestCpi({ rateCardId: specs.rateCardId, segment: specs.segment, loi: col.loi, ir: col.ir });

// CPI used for totals: the manual value when overridden, otherwise the rate card suggestion.
export const effectiveCpi = (col, specs) => {
  if (col.cpiManual) return num(col.cpi);
  const suggested = suggestedCpiFor(col, specs);
  return suggested === null ? NaN : suggested;
};

export const lineTotal = (col, specs) => {
  const n = num(col.n);
  const cpi = effectiveCpi(col, specs);
  return Number.isFinite(n) && Number.isFinite(cpi) ? n * cpi : 0;
};

export const specsTotal = (specs) => specs.columns.reduce((sum, c) => sum + lineTotal(c, specs), 0);

/**
 * Field errors per target group: { [columnId]: { field: message } }.
 * Values that are filled in must always be valid; `complete` also requires every row (for ordering).
 */
export const validateSpecs = (specs, { complete = false } = {}) => {
  const errors = {};
  specs.columns.forEach((c) => {
    const e = {};
    const check = (key, ok, message) => {
      if (str(c[key]).trim() === '') {
        if (complete) e[key] = 'Required';
      } else if (!ok(num(c[key]))) e[key] = message;
    };
    if (!str(c.label).trim()) e.label = 'Name the target group';
    check('n', (v) => Number.isInteger(v) && v >= 1 && v <= 100000, 'Whole number, 1–100,000');
    check('loi', (v) => v > 0 && v <= 120, 'More than 0, up to 120 min');
    check('ir', (v) => v > 0 && v <= 100, 'More than 0, up to 100%');
    if (c.cpiManual && str(c.cpi).trim() !== '' && !(num(c.cpi) > 0)) e.cpi = 'Must be more than 0';
    else if (complete && !Number.isFinite(effectiveCpi(c, specs))) e.cpi = 'Enter a CPI';
    if (complete && !c.market) e.market = 'Required';
    if (Object.keys(e).length) errors[c.id] = e;
  });
  return errors;
};

export const isComplete = (specs) => specs.columns.length > 0 && Object.keys(validateSpecs(specs, { complete: true })).length === 0;

// Server-side shape checks shared by the mock API.
export const specsShapeError = (specs) => {
  if (!SEGMENTS.includes(specs.segment)) return 'Choose a segment.';
  if (!Array.isArray(specs.columns) || specs.columns.length === 0) return 'Add at least one target group.';
  if (specs.columns.length > MAX_TARGET_GROUPS) return `Up to ${MAX_TARGET_GROUPS} target groups are allowed.`;
  return '';
};

// Read-only rows for the Project tab and the order snapshot.
export const scopeRows = (specs) =>
  specs.columns.map((c) => ({
    id: c.id,
    label: c.label.trim(),
    market: c.market,
    n: num(c.n),
    loi: num(c.loi),
    ir: num(c.ir),
    cpi: effectiveCpi(c, specs),
    total: lineTotal(c, specs),
  }));

const fmtNumber = (v) => (Number.isFinite(v) ? v.toLocaleString('en-US') : '—');

/**
 * Plain-text pricing table for the reply email. Rows unticked in the matrix are left out;
 * only target groups with both N and CPI are quoted. Returns '' when nothing can be quoted.
 */
export const quoteText = (specs) => {
  const inc = specs.include;
  const rows = specs.columns.filter((c) => lineTotal(c, specs) > 0);
  if (!rows.length) return '';
  const fields = [
    ['Target group', (c) => c.label.trim() || '—'],
    inc.market && ['Mkt', (c) => (c.market ? `${c.market} (${countryName(c.market)})` : '—')],
    inc.n && ['N', (c) => fmtNumber(num(c.n))],
    inc.loi && ['LOI', (c) => (c.loi ? `${c.loi} min` : '—')],
    inc.ir && ['IR', (c) => (c.ir ? `${c.ir}%` : '—')],
    inc.cpi && ['CPI', (c) => formatUsd(effectiveCpi(c, specs))],
    ['Total', (c) => formatUsd(lineTotal(c, specs))],
  ].filter(Boolean);
  const total = rows.reduce((sum, c) => sum + lineTotal(c, specs), 0);
  return [
    'Quote summary (USD)',
    fields.map(([label]) => label).join(' | '),
    ...rows.map((c) => fields.map(([, value]) => value(c)).join(' | ')),
    `Total bid value: ${formatUsd(total)}`,
  ].join('\n');
};
