// Management reports, computed from biddingApi.reportData(): bid conversion, sales and PM performance, CPI / GM,
// lost-opportunity reasons, pending workload, turnaround and client-wise business. Amounts are in USD.
//   bid row:   { id, code, client, owner, status, reason, segments, studyType, receivedAt, firstAssignedAt,
//                submittedAt, closedAt, valueUsd, acknowledged, ackDueAt, followUps, lastClientAt, lastQuotedAt, orders }
//   order row: { id, projectId, bidId, bidCode, client, owner, pmName, raisedBy, receivedAt, assignDurationMs,
//                studyType, totalUsd, originalTotalUsd, gm, n, achievedN, avgCpiUsd, status, project, closed,
//                closingUsd, diffUsd, mismatch, changes, pendingRevision }
import { BID_STATUS, FOLLOW_UP_AFTER_DAYS, LOST_REASONS } from './constants';
import { stats } from './insights';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const time = (iso) => (iso ? new Date(iso).getTime() : NaN);
const sum = (list, fn) => list.reduce((s, x) => s + (Number(fn(x)) || 0), 0);
const ratio = (a, b) => (b ? a / b : null);

export const PERIODS = [
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last 12 months' },
  { value: '', label: 'All time' },
];

/** Rows whose `key` date falls in the last `days` days (every row when days is empty). */
export const inPeriod = (rows, days, key = 'receivedAt', now = Date.now()) =>
  days ? rows.filter((r) => now - time(r[key]) <= Number(days) * DAY) : rows;

export const wasQuoted = (b) => Boolean(b.submittedAt) || b.orders > 0;
export const wasWon = (b) => b.orders > 0 || b.status === BID_STATUS.ORDERED;
export const isLost = (b) => b.status === BID_STATUS.CLOSED && LOST_REASONS.includes(b.reason);
export const isPassed = (b) => b.status === BID_STATUS.CLOSED && !LOST_REASONS.includes(b.reason);
const quoteMs = (b) => time(b.submittedAt) - time(b.receivedAt);
const assignMs = (b) => time(b.firstAssignedAt) - time(b.receivedAt);
const finiteMs = (v) => (Number.isFinite(v) && v >= 0 ? v : null);

/** Bid conversion: received → quoted → won, and what happened to the rest. */
export const conversion = (bids) => {
  const quoted = bids.filter(wasQuoted);
  const won = bids.filter(wasWon);
  return {
    received: bids.length,
    quoted: quoted.length,
    won: won.length,
    lost: bids.filter(isLost).length,
    passed: bids.filter(isPassed).length,
    inProgress: bids.filter((b) => b.status === BID_STATUS.IN_PROGRESS).length,
    awaiting: bids.filter((b) => b.status === BID_STATUS.SUBMITTED).length,
    quoteRate: ratio(quoted.length, bids.length),
    winRate: ratio(won.length, quoted.length),
    quotedUsd: sum(quoted, (b) => b.valueUsd),
  };
};

const gmOf = (orders) => stats(orders.map((o) => o.gm));

/** Per Sales owner: bids, quotes, wins, revenue, GM and speed. `owners` keeps the order; unassigned bids are left out. */
export const salesPerformance = (bids, orders, owners) =>
  owners.map((name) => {
    const mine = bids.filter((b) => b.owner === name);
    const myOrders = orders.filter((o) => o.owner === name);
    const c = conversion(mine);
    return {
      name,
      ...c,
      revenueUsd: sum(myOrders, (o) => o.totalUsd),
      orders: myOrders.length,
      gm: gmOf(myOrders)?.avg ?? null,
      quoteTat: stats(mine.map(quoteMs).map(finiteMs))?.median ?? null,
      assignTat: stats(mine.map(assignMs).map(finiteMs))?.median ?? null,
    };
  });

/** Per PM: orders handled, projects created and closed, assignment speed, changes, value mismatches. */
export const pmPerformance = (orders) => {
  const names = [...new Set(orders.map((o) => o.pmName || ''))].sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b)));
  return names.map((name) => {
    const mine = orders.filter((o) => (o.pmName || '') === name);
    return {
      name: name || 'Not assigned yet',
      assigned: Boolean(name),
      orders: mine.length,
      projects: mine.filter((o) => o.project).length,
      closed: mine.filter((o) => o.closed).length,
      valueUsd: sum(mine, (o) => o.totalUsd),
      n: sum(mine, (o) => o.n),
      // Only orders closed with the completes achieved count; null when none has them.
      achievedN: mine.some((o) => Number.isFinite(o.achievedN)) ? sum(mine, (o) => o.achievedN) : null,
      assignTat: stats(mine.map((o) => finiteMs(o.assignDurationMs)))?.median ?? null,
      changes: sum(mine, (o) => o.changes),
      mismatches: mine.filter((o) => o.mismatch).length,
      pendingRevisions: mine.filter((o) => o.pendingRevision).length,
    };
  });
};

/** CPI and GM by a key of the orders ('studyType' or 'client'), most revenue first. */
export const cpiGmBy = (orders, key, label = (v) => v) => {
  const groups = new Map();
  orders.forEach((o) => {
    const k = o[key] || '';
    groups.set(k, [...(groups.get(k) || []), o]);
  });
  return [...groups.entries()]
    .map(([k, list]) => {
      const n = sum(list, (o) => o.n);
      return {
        key: k,
        label: label(k) || 'Not set',
        orders: list.length,
        revenueUsd: sum(list, (o) => o.totalUsd),
        n,
        // CPI weighted by sample size.
        cpiUsd: n ? sum(list, (o) => (Number.isFinite(o.avgCpiUsd) ? o.avgCpiUsd * o.n : 0)) / n : null,
        gm: gmOf(list),
      };
    })
    .sort((a, b) => b.revenueUsd - a.revenueUsd);
};

/** Why bids did not go ahead: one row per reason, most frequent first, marked lost (client side) or passed (ours). */
export const lostReasons = (bids) => {
  const closed = bids.filter((b) => b.status === BID_STATUS.CLOSED);
  const counts = new Map();
  closed.forEach((b) => {
    const reason = b.reason || 'No reason given';
    counts.set(reason, (counts.get(reason) || 0) + 1);
  });
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count, lost: LOST_REASONS.includes(reason), valueUsd: sum(closed.filter((b) => (b.reason || 'No reason given') === reason), (b) => b.valueUsd) }))
    .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
};

const followUpDue = (b, now) => {
  if (b.status !== BID_STATUS.SUBMITTED) return false;
  const quoted = b.lastQuotedAt || b.submittedAt;
  if (b.lastClientAt && quoted && b.lastClientAt > quoted) return false;
  // Due FOLLOW_UP_AFTER_DAYS after the quote or the last follow-up, as on the Follow-up Tracker.
  const lastContact = [quoted, b.lastFollowUpAt].filter(Boolean).sort().pop();
  return now - time(lastContact) >= FOLLOW_UP_AFTER_DAYS * DAY;
};

/**
 * Pending workload per Sales owner (whatever the period: it is what is open now), plus the team's unassigned bids
 * and the orders still waiting for a PM.
 */
export const workload = (bids, orders, owners, now = Date.now()) => {
  const open = bids.filter((b) => b.status !== BID_STATUS.CLOSED && b.status !== BID_STATUS.ORDERED);
  const row = (list) => ({
    inProgress: list.filter((b) => b.status === BID_STATUS.IN_PROGRESS).length,
    notAcknowledged: list.filter((b) => b.status === BID_STATUS.IN_PROGRESS && !b.acknowledged).length,
    overdue: list.filter((b) => b.status === BID_STATUS.IN_PROGRESS && b.ackDueAt && time(b.ackDueAt) < now).length,
    awaitingFeedback: list.filter((b) => b.status === BID_STATUS.SUBMITTED).length,
    followUpsDue: list.filter((b) => followUpDue(b, now)).length,
  });
  return {
    people: owners.map((name) => {
      const r = row(open.filter((b) => b.owner === name));
      return { name, ...r, total: r.inProgress + r.awaitingFeedback };
    }),
    unassigned: open.filter((b) => !b.owner).length,
    ordersWithoutPm: orders.filter((o) => !o.pmName && !o.closed).length,
  };
};

export const TURNAROUND_BUCKETS = [
  { key: 'h4', label: 'Under 4 hours', max: 4 * HOUR },
  { key: 'd1', label: '4 – 24 hours', max: DAY },
  { key: 'd2', label: '1 – 2 days', max: 2 * DAY },
  { key: 'more', label: 'Over 2 days', max: Infinity },
];

/** Turnaround from receipt to the quote (and to the first assignment): medians and the spread of quote times. */
export const turnaround = (bids) => {
  const quoteTimes = bids.map(quoteMs).map(finiteMs).filter((v) => v !== null);
  const assignTimes = bids.map(assignMs).map(finiteMs).filter((v) => v !== null);
  let floor = 0;
  const buckets = TURNAROUND_BUCKETS.map((bucket) => {
    const count = quoteTimes.filter((v) => v >= floor && v < bucket.max).length;
    floor = bucket.max;
    return { ...bucket, count };
  });
  return { quote: stats(quoteTimes), assign: stats(assignTimes), buckets };
};

/** Client-wise business: bids, quotes, wins, revenue and GM per client, most revenue first. */
export const clientBusiness = (bids, orders) => {
  const names = [...new Set([...bids.map((b) => b.client), ...orders.map((o) => o.client)])];
  return names
    .map((client) => {
      const mine = bids.filter((b) => b.client === client);
      const myOrders = orders.filter((o) => o.client === client);
      const c = conversion(mine);
      return {
        client,
        bids: mine.length,
        quoted: c.quoted,
        won: c.won,
        winRate: c.winRate,
        revenueUsd: sum(myOrders, (o) => o.totalUsd),
        gm: gmOf(myOrders)?.avg ?? null,
        lastAt: mine.map((b) => b.receivedAt).sort().pop() || null,
      };
    })
    .sort((a, b) => b.revenueUsd - a.revenueUsd || b.bids - a.bids);
};
