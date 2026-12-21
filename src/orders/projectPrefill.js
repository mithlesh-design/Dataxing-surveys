// Surveys > Create Survey prefilled from an order (Orders > Create Project): the fields the PM would otherwise
// copy from the order. Every field stays editable in the form.
import { emptyForm, formChild } from '../components/surveys/form/formState';
import { PROJECT_ID_PREFIX } from '../data/constants';
import { ALL_DEVICES } from '../bidding/constants';
import { orderMarkets } from '../bidding/orders';

const PROJECT_NAME_MAX = 60;

const round = (v, digits) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

// N-weighted average of `value` over the order's market lines (a plain average when no line has an N).
const weighted = (lines, value) => {
  const usable = lines.filter((l) => Number.isFinite(value(l)));
  if (!usable.length) return null;
  const totalN = usable.reduce((sum, l) => sum + (Number.isFinite(l.n) ? l.n : 0), 0);
  if (!totalN) return usable.reduce((sum, l) => sum + value(l), 0) / usable.length;
  return usable.reduce((sum, l) => sum + value(l) * (Number.isFinite(l.n) ? l.n : 0), 0) / totalN;
};

/**
 * The order's survey values: Project ID (the order's DXD), PM, client, IR, LOI, final CPI and currency, devices and
 * markets (with the additional countries) with their final N as the client quota. With several target groups or
 * markets the survey's single IR / CPI is the N-weighted average and LOI the longest (`blended` says so).
 */
export const orderSurveyValues = (order) => {
  const groups = order.scope || [];
  const devices = order.devices?.length ? order.devices : ALL_DEVICES;
  const added = order.additionalMarkets || [];
  const lines = [
    ...groups.flatMap((g) => (g.markets || []).map((m) => ({ n: m.n, cpi: m.cpi, ir: g.ir }))),
    ...added.map((m) => ({ n: m.n, cpi: m.cpi })),
  ];
  const lois = groups.map((g) => g.loi).filter(Number.isFinite);
  const cpi = weighted(lines, (l) => l.cpi);
  const ir = weighted(lines, (l) => l.ir);
  const cpis = new Set(lines.map((l) => l.cpi).filter(Number.isFinite));
  const irs = new Set(groups.map((g) => g.ir).filter(Number.isFinite));
  return {
    projectNumber: order.projectNumber || String(order.projectId || '').replace(PROJECT_ID_PREFIX, ''),
    pmName: order.pmName || '',
    client: order.client || '',
    ir: ir === null ? '' : String(round(ir, 1)),
    loi: lois.length ? String(Math.ceil(Math.max(...lois))) : '',
    cpi: cpi === null ? '' : String(round(cpi, 2)),
    // The survey form takes a 3-letter code; another currency text is left for the PM to enter.
    currency: /^[A-Z]{3}$/.test(order.currency) ? order.currency : '',
    devices: Object.fromEntries(ALL_DEVICES.map((d) => [d, devices.includes(d)])),
    markets: [...orderMarkets(order), ...added.map((m) => ({ code: m.code, n: m.n }))],
    blended: cpis.size > 1 || irs.size > 1 || new Set(lois).size > 1,
  };
};

// Create Survey form state for an order.
export const projectPrefill = (order) => {
  const v = orderSurveyValues(order);
  const form = emptyForm();
  return {
    ...form,
    projectName: `${order.client} ${order.projectId}`.slice(0, PROJECT_NAME_MAX).trim(),
    projectNumber: v.projectNumber,
    pmName: v.pmName,
    client: v.client,
    clientIr: v.ir,
    surveyLength: v.loi || form.surveyLength,
    costPerInterview: v.cpi || form.costPerInterview,
    currency: v.currency,
    devices: { ...v.devices },
    children: v.markets.length ? v.markets.map((m) => ({ ...formChild(m.code), clientQuota: String(m.n || '') })) : form.children,
  };
};
