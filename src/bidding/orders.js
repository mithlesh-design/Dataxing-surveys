// Order helpers shared by the bidding API and the Orders module: status, order type, the markets / CPI /
// targeting summary, the order's timeline and its time to assign (order generated → first PM assignment),
// which measures the PM team's responsiveness.
import { countryName } from '../data/constants';
import { DEVICE_OPTIONS, ORDER_ASSIGN_TARGET_MINUTES, ORDER_TYPE_OTHERS, ORDER_TYPES } from './constants';
import { formatDuration, formatUsd } from './format';

// Workflow: Unassigned → Assigned (a PM has it) → Project Created (the PM created the survey project from it).
export const ORDER_STATUS = { UNASSIGNED: 'Unassigned', ASSIGNED: 'Assigned', PROJECT: 'Project Created' };
export const ORDER_STATUSES = Object.values(ORDER_STATUS);

export const ORDER_STATUS_BADGE = {
  [ORDER_STATUS.UNASSIGNED]: 'badge-warning',
  [ORDER_STATUS.ASSIGNED]: 'badge-success',
  [ORDER_STATUS.PROJECT]: 'badge-primary',
};

// Quick filter pills above the Orders table.
export const ORDER_STAGES = [
  { value: '', label: 'All Orders', status: null },
  { value: 'unassigned', label: 'Unassigned', status: ORDER_STATUS.UNASSIGNED },
  { value: 'assigned', label: 'Assigned', status: ORDER_STATUS.ASSIGNED },
  { value: 'project', label: 'Project Created', status: ORDER_STATUS.PROJECT },
];

export const orderStatus = (order) => {
  if (order.project) return ORDER_STATUS.PROJECT;
  return order.pmName ? ORDER_STATUS.ASSIGNED : ORDER_STATUS.UNASSIGNED;
};

// "SO", "QUAL", "Others: CATI + online" ... Orders stored with an unknown code show the code as it is.
export const orderTypeLabel = (order) => {
  const type = ORDER_TYPES.find((t) => t.code === order?.orderType);
  if (!type) return order?.orderType || '—';
  const details = String(order.methodology || '').trim();
  return type.code === ORDER_TYPE_OTHERS && details ? `${type.label}: ${details}` : type.label;
};

export const deviceLabel = (value) => DEVICE_OPTIONS.find((d) => d.value === value)?.label || '';

const range = (values, format) => {
  const v = [...new Set(values.filter(Number.isFinite))].sort((a, b) => a - b);
  if (!v.length) return '';
  return v.length === 1 ? format(v[0]) : `${format(v[0])}–${format(v[v.length - 1])}`;
};

/**
 * Markets of an order (from its scope snapshot), for the Orders list: total N and the CPI, a range when the
 * market's target groups have different CPIs. [{ code, name, n, cpi: '$4.50' | '$3.50–$4.20' | '' }]
 */
export const orderMarkets = (order) => {
  const byCode = new Map();
  (order.scope || []).forEach((g) =>
    (g.markets || []).forEach((m) => {
      const entry = byCode.get(m.code) || { code: m.code, n: 0, cpis: [] };
      if (Number.isFinite(m.n)) entry.n += m.n;
      if (Number.isFinite(m.cpi)) entry.cpis.push(m.cpi);
      byCode.set(m.code, entry);
    }),
  );
  return [...byCode.values()].map((e) => ({ code: e.code, name: countryName(e.code), n: e.n, cpi: range(e.cpis, formatUsd) }));
};

// Who the order targets: its target groups, their LOI and IR (ranges across groups) and the device compatibility.
export const orderTargeting = (order) => {
  const groups = order.scope || [];
  return {
    groups: groups.map((g) => String(g.label || '').trim()).filter(Boolean),
    loi: range(groups.map((g) => g.loi), (v) => `${v} min`),
    ir: range(groups.map((g) => g.ir), (v) => `${v}%`),
    device: deviceLabel(order.device),
  };
};

export const inOrderStage = (order, stage) => {
  const def = ORDER_STAGES.find((s) => s.value === stage);
  return !def || !def.status || orderStatus(order) === def.status;
};

const ms = (iso) => new Date(iso).getTime();

export const msBetween = (from, to) => Math.max(0, ms(to) - ms(from));

// Orders raised before assignment tracking only store receivedAt / assignedAt: rebuild their timeline from those.
const legacyHistory = (order) => {
  const events = [{ id: `${order.id}-created`, type: 'created', at: order.receivedAt, who: order.raisedBy || '' }];
  if (order.pmName && order.assignedAt) {
    events.push({ id: `${order.id}-assigned`, type: 'assigned', at: order.assignedAt, who: '', pmName: order.pmName, from: '' });
  }
  return events;
};

/**
 * Assignment tracking of an order, with fallbacks for orders stored before it existed.
 * - history: created / assigned / reassigned / unassigned / notes events, oldest first
 * - firstAssignedAt, assignDurationMs: when the order first got a PM, and how long after it was generated
 * - waitingSince: for an unassigned order, since when it has been waiting (generated, or last unassigned)
 */
export const orderTracking = (order) => {
  const history = order.history?.length ? order.history : legacyHistory(order);
  const firstAssignedAt = order.firstAssignedAt || history.find((e) => e.type === 'assigned')?.at || null;
  let assignDurationMs = null;
  if (Number.isFinite(order.assignDurationMs)) assignDurationMs = order.assignDurationMs;
  else if (firstAssignedAt) assignDurationMs = msBetween(order.receivedAt, firstAssignedAt);
  let waitingSince = null;
  if (!order.pmName) {
    const lastUnassigned = history.filter((e) => e.type === 'unassigned').pop();
    waitingSince = lastUnassigned?.at || order.receivedAt;
  }
  return { history, firstAssignedAt, assignDurationMs, waitingSince };
};

// "25m", or "under 1m" for very quick assignments.
export const durationLabel = (value) => (value < 60000 ? 'under 1m' : formatDuration(value));

/**
 * Time indicator for an order row (expects the API's order row, which carries the tracking fields).
 * tone: ok / warn (past half the target) / late (past the target) for waiting orders;
 * done (assigned within the target) / slow (assigned after it) once a PM has it.
 */
export const assignmentTime = (order, now = Date.now()) => {
  const target = ORDER_ASSIGN_TARGET_MINUTES * 60000;
  if (order.pmName) {
    const d = order.assignDurationMs;
    if (!Number.isFinite(d)) return { label: 'Assigned', tone: 'done' };
    return { label: `Assigned in ${durationLabel(d)}`, tone: d <= target ? 'done' : 'slow' };
  }
  const waited = Math.max(0, now - ms(order.waitingSince || order.receivedAt));
  const tone = waited >= target ? 'late' : waited >= target / 2 ? 'warn' : 'ok';
  return { label: `Waiting ${durationLabel(waited)}`, tone };
};

export const ASSIGN_TARGET_LABEL = `Target: a PM within ${formatDuration(ORDER_ASSIGN_TARGET_MINUTES * 60000)} of the order`;
