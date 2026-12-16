// Specs (feasibility / pricing matrix) helpers: shape, CPI suggestion, totals, validation and quote text.
//
// specs = {
//   segment,
//   rateCardId,                               // assigned by the system; users can only view it
//   include: { loi, ir, market, n, cpi },     // built-in rows that go into the quote text
//   rows: [{ id, type, label, include }],     // custom rows added with "Add Row"
//   columns: [{                               // one per target group
//     id, label, loi, ir,
//     markets: [{ code, n, cpi, cpiManual }], // N and CPI belong to each selected market
//     custom: { [rowId]: value },             // values of the custom rows
//   }],
//   fieldworkDays,                            // optional free text such as "5–7", shown as FW Days in the quote
//   device,                                   // device compatibility (DEVICE_OPTIONS), shown in the quote notes
//   services: [{ id, name, cost, timeline, note }], // optional additional services (programming, hosting...)
// }
import { uuid } from '../utils/ids';
import { COUNTRIES, countryName } from '../data/constants';
import { DEFAULT_RATE_CARD, suggestCpi } from './rateCards';
import { DEFAULT_DEVICE, DEVICE_OPTIONS, MAX_CUSTOM_ROWS, MAX_SERVICES, MAX_TARGET_GROUPS, SEGMENTS } from './constants';
import { formatUsd } from './format';

// Built-in rows. LOI and IR belong to the target group; N and CPI to each of its markets.
export const SPEC_ROWS = {
  loi: { label: 'LOI', hint: 'Length of interview (min)' },
  ir: { label: 'IR', hint: 'Incidence rate (%)' },
  market: { label: 'Mkt', hint: 'Markets (select one or more)' },
  n: { label: 'N', hint: 'Sample size (completes)' },
  cpi: { label: 'CPI', hint: 'Cost per interview (USD)' },
};

export const DEFAULT_INCLUDE = { loi: true, ir: true, market: true, n: true, cpi: true };

// Row types offered by "Add Row". Pricing rows change the line total; the others are extra specs for the quote.
export const CUSTOM_ROW_TYPES = [
  { type: 'text', name: 'Text', defaultLabel: 'Notes', hint: 'Free text, e.g. quotas or incentives', pricing: false },
  { type: 'number', name: 'Number', defaultLabel: 'Value', hint: 'A number, e.g. questions in the survey', pricing: false },
  { type: 'fee', name: 'Fee (USD)', defaultLabel: 'Setup fee', hint: 'Flat amount added to the line total', pricing: true },
  { type: 'discountAmount', name: 'Discount (USD)', defaultLabel: 'Discount', hint: 'Flat amount taken off the line total', pricing: true },
  { type: 'discountPercent', name: 'Discount (%)', defaultLabel: 'Discount', hint: 'Percentage taken off the line total', pricing: true },
];

export const customRowType = (type) => CUSTOM_ROW_TYPES.find((t) => t.type === type) || CUSTOM_ROW_TYPES[0];

export const newMarket = (code, values = {}) => ({ code, n: '', cpi: '', cpiManual: false, ...values });

export const newTargetGroup = (index, values = {}) => ({
  id: uuid(),
  label: `Client / Aud ${index}`,
  loi: '',
  ir: '',
  markets: [],
  custom: {},
  ...values,
});

export const newCustomRow = (type) => {
  const t = customRowType(type);
  return { id: uuid(), type: t.type, label: t.defaultLabel, include: true };
};

export const newService = (values = {}) => ({ id: uuid(), name: '', cost: '', timeline: '', note: '', ...values });

export const emptySpecs = () => ({
  rateCardId: DEFAULT_RATE_CARD,
  include: { ...DEFAULT_INCLUDE },
  rows: [],
  columns: [newTargetGroup(1)],
  fieldworkDays: '',
  device: DEFAULT_DEVICE,
  services: [],
});

const str = (v) => (v === null || v === undefined ? '' : String(v));

// Inputs are edited as strings; a CPI is only stored when it was entered by hand.
export const normalizeMarket = (m) => ({
  code: str(m.code),
  n: str(m.n),
  cpi: m.cpiManual ? str(m.cpi) : '',
  cpiManual: Boolean(m.cpiManual),
});

export const normalizeRow = (r) => ({ id: r.id, type: customRowType(r.type).type, label: str(r.label), include: r.include !== false });

// `rows` are the custom rows: a column keeps a value for each of them, in row order.
export const normalizeColumn = (c, rows = []) => ({
  id: c.id,
  label: str(c.label),
  loi: str(c.loi),
  ir: str(c.ir),
  markets: (c.markets || []).map(normalizeMarket),
  custom: Object.fromEntries(rows.map((r) => [r.id, str(c.custom?.[r.id])])),
});

export const normalizeService = (s) => ({ id: str(s.id), name: str(s.name), cost: str(s.cost), timeline: str(s.timeline), note: str(s.note) });

export const normalizeDevice = (value) => (DEVICE_OPTIONS.some((d) => d.value === value) ? value : DEFAULT_DEVICE);

// A service row nothing was typed into; it is dropped when the specs are saved.
export const isBlankService = (s) => ![s.name, s.cost, s.timeline, s.note].some((v) => str(v).trim());

// Editable specs for a bid (the bid's segment is edited together with its specs).
// Bids saved before fieldwork days, device compatibility and services existed get the defaults.
export const specsFromBid = (bid) => {
  const rows = (bid.specs?.rows || []).map(normalizeRow);
  return {
    segment: bid.segment,
    rateCardId: bid.specs?.rateCardId || DEFAULT_RATE_CARD,
    include: { ...DEFAULT_INCLUDE, ...(bid.specs?.include || {}) },
    rows,
    columns: (bid.specs?.columns || []).map((c) => normalizeColumn(c, rows)),
    fieldworkDays: str(bid.specs?.fieldworkDays),
    device: normalizeDevice(bid.specs?.device),
    services: (bid.specs?.services || []).map(normalizeService),
  };
};

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

// ---------- pricing ----------

// The rate card prices by segment, LOI and IR, so every market of a target group gets the same suggestion.
export const suggestedCpiFor = (col, specs) => suggestCpi({ rateCardId: specs.rateCardId, segment: specs.segment, loi: col.loi, ir: col.ir });

// CPI used for totals: the manual value when overridden, otherwise the rate card suggestion.
export const effectiveCpi = (market, col, specs) => {
  if (market.cpiManual) return num(market.cpi);
  const suggested = suggestedCpiFor(col, specs);
  return suggested === null ? NaN : suggested;
};

export const marketTotal = (market, col, specs) => {
  const n = num(market.n);
  const cpi = effectiveCpi(market, col, specs);
  return Number.isFinite(n) && Number.isFinite(cpi) ? n * cpi : 0;
};

// N × CPI summed over the target group's markets.
export const subtotal = (col, specs) => col.markets.reduce((sum, m) => sum + marketTotal(m, col, specs), 0);

const pricingValue = (row, raw) => {
  const v = num(str(raw).trim());
  if (row.type === 'discountPercent') return v > 0 && v <= 100 ? v : NaN;
  return v > 0 ? v : NaN;
};

/**
 * Fees and discounts of one target group, in row order: [{ row, value, amount }] (amount is signed USD).
 * Fees and flat discounts apply first; percentage discounts are taken off the result.
 */
export const adjustments = (col, specs) => {
  const pricing = specs.rows
    .filter((r) => customRowType(r.type).pricing)
    .map((row) => ({ row, value: pricingValue(row, col.custom?.[row.id]) }))
    .filter((a) => Number.isFinite(a.value));
  const flat = pricing.reduce((sum, a) => sum + (a.row.type === 'fee' ? a.value : a.row.type === 'discountAmount' ? -a.value : 0), 0);
  const base = Math.max(0, subtotal(col, specs) + flat);
  return pricing.map((a) => {
    if (a.row.type === 'fee') return { ...a, amount: a.value };
    if (a.row.type === 'discountAmount') return { ...a, amount: -a.value };
    return { ...a, amount: -(base * a.value) / 100 };
  });
};

export const adjustmentLabel = ({ row, value }) => {
  const label = row.label.trim() || customRowType(row.type).defaultLabel;
  return row.type === 'discountPercent' ? `${label} (${value}%)` : label;
};

export const lineTotal = (col, specs) => Math.max(0, subtotal(col, specs) + adjustments(col, specs).reduce((sum, a) => sum + a.amount, 0));

// Sample cost: every target group's line total (the "Total" of the quote's first table).
export const sampleTotal = (specs) => specs.columns.reduce((sum, c) => sum + lineTotal(c, specs), 0);

const serviceCost = (s) => {
  const v = num(str(s.cost).trim());
  return Number.isFinite(v) && v >= 0 ? v : NaN;
};

// Additional services that can be quoted: named, with a valid cost.
export const quotedServices = (specs) =>
  (specs.services || [])
    .filter((s) => str(s.name).trim() && Number.isFinite(serviceCost(s)))
    .map((s) => ({ id: s.id, name: str(s.name).trim(), cost: serviceCost(s), timeline: str(s.timeline).trim(), note: str(s.note).trim() }));

export const servicesTotal = (specs) => quotedServices(specs).reduce((sum, s) => sum + s.cost, 0);

// Bid value: sample cost plus additional services (the quote's Grand Total).
export const specsTotal = (specs) => sampleTotal(specs) + servicesTotal(specs);

export const hasPricingRows = (specs) => specs.rows.some((r) => customRowType(r.type).pricing);

// ---------- validation ----------

/**
 * Field errors: { [columnId]: { field: message } } plus { 'row:<id>': { label } } for unnamed custom rows
 * and { 'service:<id>': { name, cost } } for additional services.
 * Column fields are 'label', 'loi', 'ir', 'markets', 'n:<market>', 'cpi:<market>' and 'row:<rowId>'.
 * Values that are filled in must always be valid; `complete` also requires LOI, IR, a market and N / CPI
 * for every market (needed to raise an order). Custom rows are always optional.
 */
export const validateSpecs = (specs, { complete = false } = {}) => {
  const errors = {};
  specs.rows.forEach((r) => {
    if (!str(r.label).trim()) errors[`row:${r.id}`] = { label: 'Name the row' };
  });
  specs.columns.forEach((c) => {
    const e = {};
    const check = (key, raw, ok, message) => {
      if (str(raw).trim() === '') {
        if (complete) e[key] = 'Required';
      } else if (!ok(num(raw))) e[key] = message;
    };
    if (!str(c.label).trim()) e.label = 'Name the target group';
    check('loi', c.loi, (v) => v > 0 && v <= 120, 'More than 0, up to 120 min');
    check('ir', c.ir, (v) => v > 0 && v <= 100, 'More than 0, up to 100%');
    if (complete && !c.markets.length) e.markets = 'Select at least one market';
    c.markets.forEach((m) => {
      check(`n:${m.code}`, m.n, (v) => Number.isInteger(v) && v >= 1 && v <= 100000, 'Whole number, 1–100,000');
      if (m.cpiManual && str(m.cpi).trim() !== '' && !(num(m.cpi) > 0)) e[`cpi:${m.code}`] = 'Must be more than 0';
      else if (complete && !Number.isFinite(effectiveCpi(m, c, specs))) e[`cpi:${m.code}`] = 'Enter a CPI';
    });
    specs.rows.forEach((r) => {
      const raw = str(c.custom?.[r.id]).trim();
      if (!raw || r.type === 'text') return;
      const key = `row:${r.id}`;
      if (r.type === 'number') {
        if (!Number.isFinite(num(raw))) e[key] = 'Enter a number';
      } else if (!Number.isFinite(pricingValue(r, raw))) {
        e[key] = r.type === 'discountPercent' ? 'More than 0, up to 100%' : 'Must be more than 0';
      }
    });
    if (Object.keys(e).length) errors[c.id] = e;
  });
  (specs.services || []).forEach((s) => {
    if (isBlankService(s)) return;
    const e = {};
    if (!str(s.name).trim()) e.name = 'Name the service';
    if (str(s.cost).trim() === '') e.cost = 'Enter a cost';
    else if (!Number.isFinite(serviceCost(s))) e.cost = '0 or more';
    if (Object.keys(e).length) errors[`service:${s.id}`] = e;
  });
  return errors;
};

export const isComplete = (specs) => specs.columns.length > 0 && Object.keys(validateSpecs(specs, { complete: true })).length === 0;

const COUNTRY_CODES = new Set(COUNTRIES.map((c) => c.code));

// Server-side shape checks shared by the mock API.
export const specsShapeError = (specs) => {
  if (!SEGMENTS.includes(specs.segment)) return 'Choose a segment.';
  if (!Array.isArray(specs.columns) || specs.columns.length === 0) return 'Add at least one target group.';
  if (specs.columns.length > MAX_TARGET_GROUPS) return `Up to ${MAX_TARGET_GROUPS} target groups are allowed.`;
  if (specs.rows.length > MAX_CUSTOM_ROWS) return `Up to ${MAX_CUSTOM_ROWS} extra rows are allowed.`;
  if ((specs.services || []).length > MAX_SERVICES) return `Up to ${MAX_SERVICES} additional services are allowed.`;
  if (!DEVICE_OPTIONS.some((d) => d.value === specs.device)) return 'Choose the device compatibility.';
  for (const c of specs.columns) {
    const codes = c.markets.map((m) => m.code);
    if (codes.some((code) => !COUNTRY_CODES.has(code))) return 'Unknown market.';
    if (new Set(codes).size !== codes.length) return 'A market can only be added once per target group.';
  }
  return '';
};

// ---------- read-only views ----------

/**
 * Target groups for the Project tab, the order snapshot and the quote: per group its markets
 * ({ code, n, cpi, total }), its fees / discounts ({ label, amount }) and its notes from text / number rows.
 */
export const scopeRows = (specs) =>
  specs.columns.map((c) => ({
    id: c.id,
    label: c.label.trim(),
    loi: num(c.loi),
    ir: num(c.ir),
    markets: c.markets.map((m) => ({ code: m.code, n: num(m.n), cpi: effectiveCpi(m, c, specs), total: marketTotal(m, c, specs) })),
    adjustments: adjustments(c, specs).map((a) => ({ label: adjustmentLabel(a), amount: a.amount })),
    notes: specs.rows
      .filter((r) => !customRowType(r.type).pricing && str(c.custom?.[r.id]).trim())
      .map((r) => ({ label: r.label.trim(), value: str(c.custom[r.id]).trim(), include: r.include })),
    subtotal: subtotal(c, specs),
    total: lineTotal(c, specs),
  }));

const fmtNumber = (v) => (Number.isFinite(v) ? v.toLocaleString('en-US') : '—');

export const signedUsd = (amount) => `${amount < 0 ? '-' : '+'}${formatUsd(Math.abs(amount))}`;

/**
 * Plain-text pricing table, used for the demo emails that were "sent" before HTML quotes existed
 * (new quotes are HTML, see quoteEmail.js): one line per market of each target group, then the group's
 * fees and discounts and its notes. Rows unticked in the matrix are left out (fees and discounts always show,
 * as they change the total). Only markets with both N and CPI are quoted. Returns '' when nothing can be quoted.
 */
export const quoteText = (specs) => {
  const inc = specs.include;
  const groups = scopeRows(specs).filter((g) => g.markets.some((m) => m.total > 0));
  if (!groups.length) return '';
  const fields = [
    ['Target group', (g) => g.label || '—'],
    inc.market && ['Mkt', (g, m) => `${m.code} (${countryName(m.code)})`],
    inc.n && ['N', (g, m) => fmtNumber(m.n)],
    inc.loi && ['LOI', (g) => (Number.isFinite(g.loi) ? `${g.loi} min` : '—')],
    inc.ir && ['IR', (g) => (Number.isFinite(g.ir) ? `${g.ir}%` : '—')],
    inc.cpi && ['CPI', (g, m) => formatUsd(m.cpi)],
    ['Total', (g, m) => formatUsd(m.total)],
  ].filter(Boolean);
  const lines = ['Quote summary (USD)', fields.map(([label]) => label).join(' | ')];
  groups.forEach((g) => {
    g.markets.filter((m) => m.total > 0).forEach((m) => lines.push(fields.map(([, value]) => value(g, m)).join(' | ')));
    g.adjustments.forEach((a) => lines.push(`  ${a.label}: ${signedUsd(a.amount)}`));
    if (g.adjustments.length || g.markets.filter((m) => m.total > 0).length > 1) lines.push(`  ${g.label || 'Target group'} total: ${formatUsd(g.total)}`);
    g.notes.filter((n) => n.include).forEach((n) => lines.push(`  ${n.label}: ${n.value}`));
  });
  lines.push(`Total bid value: ${formatUsd(groups.reduce((sum, g) => sum + g.total, 0))}`);
  return lines.join('\n');
};
