// Specs (feasibility / pricing matrix) helpers: shape, CPI suggestion, totals, validation and quote text.
//
// specs = {
//   rateCardId,                               // assigned by the system; users can only view it
//   include: { loi, ir, market, n, cpi },     // built-in rows that go into the quote text
//   rows: [{ id, type, label, include }],     // custom rows added with "Add Row"
//   columns: [{                               // one per target group
//     id, label, loi, ir,
//     segments: ['B2B', 'B2C'],               // the group's audience: one or several SEGMENTS
//     useOverallN,                            // "Overall N" ticked: overallN is split evenly over the markets
//     overallN,                               // that overall sample (empty when not ticked)
//     markets: [{ code, n, cpi, cpiManual }], // N and CPI belong to each selected market
//     custom: { [rowId]: value },             // values of the custom rows
//   }],
//   fieldworkDays,                            // optional free text such as "5–7", shown as FW Days in the quote
//   devices: ['desktop', 'tablet', 'mobile'], // devices the survey must work on (all = device agnostic)
//   special: ['fc', 'et'], specialOther,      // special requirements (SR), see SPECIAL_REQUIREMENTS
//   targetingApproach,                        // optional: completes "our targeting approach would be …" in the quote
//   currency, currencyOther, fxRate,          // the bid's currency and rate (see currency.js)
//   services: [{ id, name, cost, timeline, note }], // optional additional services (programming, hosting...)
// }
// Amounts (CPIs, fee and flat discount rows, service costs) are stored in USD, the rate card's currency. Every view
// shows them in the bid's currency: see specsInCurrency in raiseOrder.js, and amountIn / amountFrom in currency.js.
import { uuid } from '../utils/ids';
import { COUNTRIES, countryName } from '../data/constants';
import { DEFAULT_RATE_CARD, suggestCpi } from './rateCards';
import {
  ALL_DEVICES,
  BASE_CURRENCY,
  DEFAULT_SEGMENTS,
  MAX_CUSTOM_ROWS,
  MAX_SERVICES,
  MAX_TARGET_GROUPS,
  normalizeDevices,
  normalizeSegments,
  normalizeSpecial,
} from './constants';
import { currencyErrors, currencyFields } from './currency';
import { formatMoney, signedMoney } from './format';

// Built-in rows. LOI and IR belong to the target group; N and CPI to each of its markets.
export const SPEC_ROWS = {
  segments: { label: 'Target Audience', hint: 'B2B, B2C or Other' },
  overallN: { label: 'Overall N', hint: 'Optional: tick to split one total evenly over the markets' },
  loi: { label: 'LOI', hint: 'Length of interview (min)' },
  ir: { label: 'IR', hint: 'Incidence rate (%)' },
  market: { label: 'Mkt', hint: 'Markets (select one or more)' },
  n: { label: 'N', hint: 'Sample size (completes)' },
  cpi: { label: 'CPI', hint: 'Cost per interview' },
};

export const DEFAULT_INCLUDE = { loi: true, ir: true, market: true, n: true, cpi: true };

// Row types offered by "Add Row". Pricing rows change the line total; the others are extra specs for the quote.
export const CUSTOM_ROW_TYPES = [
  { type: 'text', name: 'Text', defaultLabel: 'Notes', hint: 'Free text, e.g. quotas or incentives', pricing: false },
  { type: 'number', name: 'Number', defaultLabel: 'Value', hint: 'A number, e.g. questions in the survey', pricing: false },
  { type: 'fee', name: 'Fee', defaultLabel: 'Setup fee', hint: 'Flat amount added to the line total', pricing: true, money: true },
  { type: 'discountAmount', name: 'Discount', defaultLabel: 'Discount', hint: 'Flat amount taken off the line total', pricing: true, money: true },
  { type: 'discountPercent', name: 'Discount (%)', defaultLabel: 'Discount', hint: 'Percentage taken off the line total', pricing: true },
];

export const customRowType = (type) => CUSTOM_ROW_TYPES.find((t) => t.type === type) || CUSTOM_ROW_TYPES[0];

// "Fee (INR)": a row type that is an amount is named with the bid's currency.
export const rowTypeName = (type, currency) => {
  const t = customRowType(type);
  return t.money ? `${t.name} (${currency || '—'})` : t.name;
};

export const newMarket = (code, values = {}) => ({ code, n: '', cpi: '', cpiManual: false, ...values });

export const newTargetGroup = (index, values = {}) => ({
  id: uuid(),
  label: `Client / Aud ${index}`,
  segments: [...DEFAULT_SEGMENTS],
  loi: '',
  ir: '',
  overallN: '',
  useOverallN: false,
  markets: [],
  custom: {},
  ...values,
});

export const newCustomRow = (type) => {
  const t = customRowType(type);
  return { id: uuid(), type: t.type, label: t.defaultLabel, include: true };
};

export const newService = (values = {}) => ({ id: uuid(), name: '', cost: '', timeline: '', note: '', ...values });

// The target group made for an audience segment of the bid ("B2B audience"); `rows` are the custom rows.
export const segmentGroup = (segment, rows = []) =>
  newTargetGroup(1, { label: `${segment} audience`, segments: [segment], custom: Object.fromEntries(rows.map((r) => [r.id, ''])) });

// One target group per segment selected for the bid: B2B + B2C gives two target groups.
export const segmentGroups = (segments, rows = []) => normalizeSegments(segments).map((s) => segmentGroup(s, rows));

export const emptySpecs = (segments = DEFAULT_SEGMENTS) => ({
  rateCardId: DEFAULT_RATE_CARD,
  include: { ...DEFAULT_INCLUDE },
  rows: [],
  columns: segmentGroups(normalizeSegments(segments).length ? segments : DEFAULT_SEGMENTS),
  fieldworkDays: '',
  devices: [...ALL_DEVICES],
  special: [],
  specialOther: '',
  targetingApproach: '',
  ...currencyFields(),
  services: [],
});

// The special requirements and targeting approach fields of `specs`, cleaned (for saving and reading).
export const extraSpecFields = (specs = {}) => ({
  special: normalizeSpecial(specs.special),
  specialOther: String(specs.specialOther ?? '').trim().slice(0, 120),
  targetingApproach: String(specs.targetingApproach ?? '').trim().slice(0, 300),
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
  segments: normalizeSegments(c.segments),
  loi: str(c.loi),
  ir: str(c.ir),
  overallN: str(c.overallN),
  useOverallN: Boolean(c.useOverallN),
  markets: (c.markets || []).map(normalizeMarket),
  custom: Object.fromEntries(rows.map((r) => [r.id, str(c.custom?.[r.id])])),
});

export const normalizeService = (s) => ({ id: str(s.id), name: str(s.name), cost: str(s.cost), timeline: str(s.timeline), note: str(s.note) });

// A service row nothing was typed into; it is dropped when the specs are saved.
export const isBlankService = (s) => ![s.name, s.cost, s.timeline, s.note].some((v) => str(v).trim());

// Editable specs for a bid.
export const specsFromBid = (bid) => {
  const rows = (bid.specs?.rows || []).map(normalizeRow);
  return {
    rateCardId: bid.specs?.rateCardId || DEFAULT_RATE_CARD,
    include: { ...DEFAULT_INCLUDE, ...(bid.specs?.include || {}) },
    rows,
    columns: (bid.specs?.columns || []).map((c) => normalizeColumn(c, rows)),
    fieldworkDays: str(bid.specs?.fieldworkDays),
    devices: normalizeDevices(bid.specs?.devices),
    ...extraSpecFields(bid.specs || {}),
    ...currencyFields(bid.specs || {}),
    services: (bid.specs?.services || []).map(normalizeService),
  };
};

// A bid's segments are those of its target groups.
export const specsSegments = (specs) => normalizeSegments(specs.columns.flatMap((c) => c.segments));

const filled = (v) => str(v).trim() !== '';

// A target group with nothing entered yet (its name and audience aside).
export const isBlankGroup = (c) =>
  !filled(c.loi) && !filled(c.ir) && !filled(c.overallN) && !(c.markets || []).length && !Object.values(c.custom || {}).some(filled);

// The target groups that unselecting segments would remove: those left without any of `segments`.
export const groupsDroppedBy = (columns, segments) => columns.filter((c) => !c.segments.some((s) => segments.includes(s)));

/**
 * Target groups for the bid's segments, when they are changed to `segments` on the Bid Email card: a segment no
 * group has yet gets its own group (segmentGroup), a segment no longer selected is taken off every group, and a
 * group left without a segment is removed. The other groups are kept as they are.
 */
export const groupsForSegments = (columns, segments, rows = []) => {
  const next = normalizeSegments(segments);
  const kept = columns
    .map((c) => ({ ...c, segments: c.segments.filter((s) => next.includes(s)) }))
    .filter((c) => c.segments.length);
  const added = next.filter((s) => !kept.some((c) => c.segments.includes(s))).map((s) => segmentGroup(s, rows));
  return [...kept, ...added];
};

/**
 * An edited draft that follows what changed in the saved target groups since `prev` without losing its edits: the
 * segments can be changed on the Bid Email card while Specs has unsaved edits, which also adds or removes groups.
 */
export const mergeSavedSegments = (draft, prev, saved) => {
  const prevIds = new Set(prev.columns.map((c) => c.id));
  const savedIds = new Set(saved.columns.map((c) => c.id));
  const draftIds = new Set(draft.columns.map((c) => c.id));
  const changed = new Map(
    saved.columns
      .filter((c) => prev.columns.some((p) => p.id === c.id && p.segments.join() !== c.segments.join()))
      .map((c) => [c.id, c.segments]),
  );
  const removed = new Set(prev.columns.filter((c) => !savedIds.has(c.id)).map((c) => c.id));
  // Segments no longer selected for the bid also come off target groups added in the draft and not saved yet.
  const kept = specsSegments(saved);
  const dropped = specsSegments(prev).filter((s) => !kept.includes(s));
  const unsaved = (c) => !prevIds.has(c.id) && !savedIds.has(c.id) && c.segments.some((s) => dropped.includes(s));
  // A group already in the draft (e.g. the draft was just saved) is not added twice.
  const added = saved.columns
    .filter((c) => !prevIds.has(c.id) && !draftIds.has(c.id))
    .map((c) => ({ ...c, custom: Object.fromEntries(draft.rows.map((r) => [r.id, str(c.custom?.[r.id])])) }));
  if (!changed.size && !removed.size && !added.length && !draft.columns.some(unsaved)) return draft;
  const follow = (c) => {
    if (changed.has(c.id)) return { ...c, segments: changed.get(c.id) };
    return unsaved(c) ? { ...c, segments: c.segments.filter((s) => !dropped.includes(s)) } : c;
  };
  return { ...draft, columns: [...draft.columns.filter((c) => !removed.has(c.id)).map(follow), ...added] };
};

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

// Sum of the N entered for a target group's markets.
export const allocatedN = (col) => col.markets.reduce((sum, m) => sum + (Number.isFinite(num(m.n)) ? num(m.n) : 0), 0);

export const MAX_OVERALL_N = 1000000;
export const MAX_MARKET_N = 100000;

// `total` split as evenly as possible over `count` markets, the remainder going to the first ones: 1,000 over
// 3 markets is 334, 333 and 333, so the split always adds up to the total.
export const splitEvenly = (total, count) => {
  const base = Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => base + (i < total - base * count ? 1 : 0));
};

/**
 * A target group with "Overall N" ticked gets the N of each of its markets from the overall N, split evenly over
 * the markets selected; it is worked out again whenever the overall N or the markets change. The N stay empty
 * while the overall N is not a whole number of at least one per market. Other groups are returned unchanged.
 */
export const withOverallSplit = (col) => {
  if (!col.useOverallN) return col;
  const overall = num(col.overallN);
  const count = col.markets.length;
  const ns = count && Number.isInteger(overall) && overall >= count && overall <= MAX_OVERALL_N ? splitEvenly(overall, count) : null;
  return { ...col, markets: col.markets.map((m, i) => ({ ...m, n: ns ? String(ns[i]) : '' })) };
};

// The stored form of a target group: the split N when "Overall N" is ticked, no overall N when it is not.
export const settleOverallN = (col) => (col.useOverallN ? withOverallSplit(col) : { ...col, overallN: '' });

// ---------- pricing ----------

/**
 * Rate card suggestion of a target group: { segment, cpi } or null. The card prices by segment, LOI and IR, so
 * every market of the group gets the same one. A group that is both B2B and B2C gets the higher of the two rates.
 */
export const rateFor = (col, specs) =>
  col.segments
    .map((segment) => ({ segment, cpi: suggestCpi({ rateCardId: specs.rateCardId, segment, loi: col.loi, ir: col.ir }) }))
    .filter((r) => r.cpi !== null)
    .reduce((best, r) => (!best || r.cpi > best.cpi ? r : best), null);

export const suggestedCpiFor = (col, specs) => rateFor(col, specs)?.cpi ?? null;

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
 * Fees and discounts of one target group, in row order: [{ row, value, amount }] (amount is signed, in the
 * currency of `specs`: USD as stored, the bid's currency for specsInCurrency).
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
 * and { 'service:<id>': { name, cost } } for additional services, { devices: { devices } } and
 * { currency: { currency, currencyOther, fxRate } }.
 * Column fields are 'label', 'segments', 'loi', 'ir', 'markets', 'overallN', 'n:<market>', 'cpi:<market>' and
 * 'row:<rowId>'. Values that are filled in must always be valid; `complete` also requires LOI, IR, a market and
 * N / CPI for every market (needed to raise an order). With "Overall N" ticked the market N are worked out from it,
 * so their problems are reported on the overall N. Custom rows are always optional.
 */
export const validateSpecs = (specs, { complete = false } = {}) => {
  const errors = {};
  if (!specs.devices.length) errors.devices = { devices: 'Choose at least one device.' };
  const money = currencyErrors(specs);
  if (Object.keys(money).length) errors.currency = money;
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
    if (!c.segments.length) e.segments = 'Choose at least one';
    const split = Boolean(c.useOverallN);
    if (split) {
      const count = c.markets.length;
      const overall = num(c.overallN);
      if (!str(c.overallN).trim()) {
        if (complete) e.overallN = 'Enter the overall N';
      } else if (!Number.isInteger(overall) || overall < 1 || overall > MAX_OVERALL_N) e.overallN = 'Whole number, 1–1,000,000';
      else if (overall < count) e.overallN = `At least 1 per market: ${count} or more`;
      else if (count && Math.ceil(overall / count) > MAX_MARKET_N) e.overallN = 'Up to 100,000 per market';
    }
    check('loi', c.loi, (v) => v > 0 && v <= 120, 'More than 0, up to 120 min');
    check('ir', c.ir, (v) => v > 0 && v <= 100, 'More than 0, up to 100%');
    if (complete && !c.markets.length) e.markets = 'Select at least one market';
    c.markets.forEach((m) => {
      if (!split) check(`n:${m.code}`, m.n, (v) => Number.isInteger(v) && v >= 1 && v <= MAX_MARKET_N, 'Whole number, 1–100,000');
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
  if (!Array.isArray(specs.columns) || specs.columns.length === 0) return 'Add at least one target group.';
  if (specs.columns.length > MAX_TARGET_GROUPS) return `Up to ${MAX_TARGET_GROUPS} target groups are allowed.`;
  if (specs.rows.length > MAX_CUSTOM_ROWS) return `Up to ${MAX_CUSTOM_ROWS} extra rows are allowed.`;
  if ((specs.services || []).length > MAX_SERVICES) return `Up to ${MAX_SERVICES} additional services are allowed.`;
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
    segments: c.segments,
    loi: num(c.loi),
    ir: num(c.ir),
    overallN: str(c.overallN).trim() ? num(c.overallN) : null,
    markets: c.markets.map((m) => ({ code: m.code, n: num(m.n), cpi: effectiveCpi(m, c, specs), total: marketTotal(m, c, specs) })),
    adjustments: adjustments(c, specs).map((a) => ({ label: adjustmentLabel(a), amount: a.amount })),
    notes: specs.rows
      .filter((r) => !customRowType(r.type).pricing && str(c.custom?.[r.id]).trim())
      .map((r) => ({ label: r.label.trim(), value: str(c.custom[r.id]).trim(), include: r.include })),
    subtotal: subtotal(c, specs),
    total: lineTotal(c, specs),
  }));

const fmtNumber = (v) => (Number.isFinite(v) ? v.toLocaleString('en-US') : '—');

/**
 * Whether the audiences (target groups) have different values of `key` ('ir', 'loi'): they are then shown per
 * audience in a table, never as one combined range.
 */
export const audiencesDiffer = (groups, key) => new Set(groups.map((g) => g[key]).filter(Number.isFinite)).size > 1;

/**
 * Plain-text pricing table, used for the demo emails that were "sent" before HTML quotes existed
 * (new quotes are HTML, see quoteEmail.js): one line per market of each target group, then the group's
 * fees and discounts and its notes. Rows unticked in the matrix are left out (fees and discounts always show,
 * as they change the total). Only markets with both N and CPI are quoted. Returns '' when nothing can be quoted.
 * `specs` are priced in `currency` (see specsInCurrency).
 */
export const quoteText = (specs, currency = BASE_CURRENCY) => {
  const money = (v) => formatMoney(v, currency);
  const inc = specs.include;
  const groups = scopeRows(specs).filter((g) => g.markets.some((m) => m.total > 0));
  if (!groups.length) return '';
  const fields = [
    ['Target group', (g) => g.label || '—'],
    inc.market && ['Mkt', (g, m) => `${m.code} (${countryName(m.code)})`],
    inc.n && ['N', (g, m) => fmtNumber(m.n)],
    inc.loi && ['LOI', (g) => (Number.isFinite(g.loi) ? `${g.loi} min` : '—')],
    inc.ir && ['IR', (g) => (Number.isFinite(g.ir) ? `${g.ir}%` : '—')],
    inc.cpi && ['CPI', (g, m) => money(m.cpi)],
    ['Total', (g, m) => money(m.total)],
  ].filter(Boolean);
  const lines = [`Quote summary (${currency})`, fields.map(([label]) => label).join(' | ')];
  groups.forEach((g) => {
    g.markets.filter((m) => m.total > 0).forEach((m) => lines.push(fields.map(([, value]) => value(g, m)).join(' | ')));
    g.adjustments.forEach((a) => lines.push(`  ${a.label}: ${signedMoney(a.amount, currency)}`));
    if (g.adjustments.length || g.markets.filter((m) => m.total > 0).length > 1) lines.push(`  ${g.label || 'Target group'} total: ${money(g.total)}`);
    g.notes.filter((n) => n.include).forEach((n) => lines.push(`  ${n.label}: ${n.value}`));
  });
  lines.push(`Total bid value: ${money(groups.reduce((sum, g) => sum + g.total, 0))}`);
  return lines.join('\n');
};
