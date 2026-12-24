// After an order is raised: the PM's specification changes, N revisions of the order value (with approval) and the
// closing value of the project, compared with the approved order value.
//
// order.pricedSpecs   the specs as ordered, in the order currency, at the final N and CPIs (see raiseOrder.js);
//                     approved N revisions change the N here, and the order value is worked out from it again
// order.changes       [{ id, at, who, role, items: [{ field, label, from, to }], note, salesRequest? }]
// order.revisions     [{ id, at, who, reason, lines: [{ key, code, group, from, to, cpi }], fromValue, toValue,
//                        approver, status: pending | approved | rejected, decidedAt, decidedBy, decisionNote }]
// order.closure       { at, who, value, approvedValue, note, achieved: { [key]: n } }
import { countryName } from '../data/constants';
import { devicesLabel, specialLabel } from './constants';
import { formatMoney, signedMoney } from './format';
import { lineKey, roundCents } from './raiseOrder';
import { scopeRows, specsTotal } from './specs';

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

/** The order's markets as they stand now: [{ key, groupId, group, code, n, cpi, total }] in the order currency. */
export const currentLines = (order) => {
  if (order.pricedSpecs) {
    return scopeRows(order.pricedSpecs).flatMap((g) =>
      g.markets.map((m) => ({ key: lineKey(g.id, m.code), groupId: g.id, group: g.label, code: m.code, n: m.n, cpi: m.cpi, total: m.total })),
    );
  }
  return (order.scope || []).flatMap((g) =>
    (g.markets || []).map((m) => ({ key: lineKey(g.id, m.code), groupId: g.id, group: g.label, code: m.code, n: m.n, cpi: m.cpi, total: m.total })),
  );
};

/** The order value (in its currency) with the N of some markets changed: `nByKey` = { [lineKey]: n }. */
export const valueWithN = (order, nByKey = {}) => {
  if (order.pricedSpecs) {
    const specs = {
      ...order.pricedSpecs,
      columns: order.pricedSpecs.columns.map((c) => ({
        ...c,
        markets: c.markets.map((m) => {
          const key = lineKey(c.id, m.code);
          return key in nByKey ? { ...m, n: String(nByKey[key]) } : m;
        }),
      })),
    };
    return { value: roundCents(specsTotal(specs)), specs };
  }
  // Orders without their priced specs: the change in N at each market's CPI.
  const delta = currentLines(order).reduce((sum, l) => (l.key in nByKey ? sum + (num(nByKey[l.key]) - l.n) * l.cpi : sum), 0);
  return { value: roundCents((order.total || 0) + delta), specs: null };
};

/**
 * The scope snapshot rebuilt from priced specs, keeping each market's bid N and bid CPI (see biddingApi
 * orderSnapshot), after an approved N revision.
 */
export const rebuiltScope = (order, specs) => {
  const before = new Map((order.scope || []).flatMap((g) => (g.markets || []).map((m) => [lineKey(g.id, m.code), m])));
  return scopeRows(specs).map((g) => ({
    ...g,
    markets: g.markets.map((m) => {
      const old = before.get(lineKey(g.id, m.code)) || {};
      return { ...m, bidN: old.bidN ?? m.n, bidCpi: old.bidCpi ?? m.cpi };
    }),
  }));
};

export const pendingRevision = (order) => (order.revisions || []).find((r) => r.status === 'pending') || null;

/** The value the order was raised at, before any approved N revision. */
export const originalValue = (order) => (Number.isFinite(order.originalTotal) ? order.originalTotal : order.total || 0);

/**
 * How the project's closing value compares with the approved order value: null until the project is closed.
 * { value, approved, diff, pct, mismatch } (diff = closing − approved, in the order currency).
 */
export const closureCheck = (order) => {
  const c = order.closure;
  if (!c) return null;
  const approved = Number.isFinite(c.approvedValue) ? c.approvedValue : order.total || 0;
  const diff = roundCents(c.value - approved);
  return { value: c.value, approved, diff, pct: approved ? (diff / approved) * 100 : 0, mismatch: Math.abs(diff) >= 0.005 };
};

export const mismatchLabel = (check, currency) =>
  check?.mismatch ? `${signedMoney(check.diff, currency)} (${check.pct > 0 ? '+' : ''}${check.pct.toFixed(1)}%) vs the approved ${formatMoney(check.approved, currency)}` : '';

// ---------- describing changes ----------

const show = (v) => (v === '' || v === null || v === undefined ? 'none' : String(v));

/** "Device criteria: Laptop/Desktop → Device Agnostic" */
export const changeText = (item) => `${item.label}: ${show(item.from)} → ${show(item.to)}`;

export const changeSummary = (items) => items.map(changeText).join('; ');

/**
 * The differences between the order's spec fields now and `next` ({ devices, special, specialOther }), as change
 * items. Markets and N are recorded by their own flows (additional countries, N revisions).
 */
export const specFieldChanges = (order, next) => {
  const items = [];
  const devicesBefore = devicesLabel(order.devices);
  const devicesAfter = devicesLabel(next.devices);
  if (devicesBefore !== devicesAfter) items.push({ field: 'devices', label: 'Device criteria', from: devicesBefore, to: devicesAfter });
  const srBefore = specialLabel(order.special, order.specialOther);
  const srAfter = specialLabel(next.special, next.specialOther);
  if (srBefore !== srAfter) items.push({ field: 'special', label: 'Special requirements (SR)', from: srBefore, to: srAfter });
  return items;
};

/** N changes as change items: [{ field: 'n:<key>', label: 'Sample size US (Nurses)', from, to }]. */
export const sampleChanges = (order, nByKey) => {
  const multi = new Set(currentLines(order).map((l) => l.groupId)).size > 1;
  return currentLines(order)
    .filter((l) => l.key in nByKey && Number(nByKey[l.key]) !== l.n)
    .map((l) => ({
      field: `n:${l.key}`,
      label: `Sample size ${countryName(l.code)}${multi && l.group ? ` (${l.group})` : ''}`,
      from: Number.isFinite(l.n) ? l.n.toLocaleString('en-US') : '—',
      to: Number(nByKey[l.key]).toLocaleString('en-US'),
    }));
};

export const CHANGE_ROLES = { PM: 'PM', SALES: 'Sales', MANAGER: 'Manager / TL' };
