// Mock REST layer for the Bidding module (bid emails, specs, replies and PM orders).
// Persists to its own localStorage key and simulates latency like surveyApi, so every screen goes through
// real loading / success / error paths. To connect a backend (e.g. the xing@dataxing.com email sync),
// keep these function signatures and replace each request(...) body with a fetch call.
import { ApiError, readDb as readSurveyDb } from '../../api/surveyApi';
import { PM_NAMES, PROJECT_ID_PREFIX } from '../../data/constants';
import { toYmd } from '../../utils/format';
import { uuid } from '../../utils/ids';
import {
  BID_OWNERS,
  BID_STAGES,
  BID_STATUS,
  BID_STATUSES,
  BIDS_INBOX,
  BIDS_INBOX_NAME,
  MIN_ORDER_VALUE_USD,
  ORDER_APPROVERS,
  ORDER_TYPE_OTHERS,
  SEGMENTS,
  UNASSIGNED,
  needsReason,
} from '../constants';
import { DEFAULT_RATE_CARD } from '../rateCards';
import {
  DEFAULT_INCLUDE,
  emptySpecs,
  normalizeColumn,
  normalizeRow,
  isBlankService,
  normalizeDevice,
  normalizeService,
  quotedServices,
  quoteText,
  scopeRows,
  specsFromBid,
  specsShapeError,
  specsTotal,
  validateSpecs,
} from '../specs';
import { emailListError, formatUsd, isEmail, outgoingCc, parseEmailList, randomBidCode, statusText, withSalesCc } from '../format';
import { buildEmailContent, buildQuoteSubject } from '../quoteEmail';
import { ORDER_STAGES, inOrderStage, msBetween, orderMarkets, orderStatus, orderTargeting, orderTracking, orderTypeLabel } from '../orders';
import { approvalState, defaultFinalCpis, orderPricing, roundCents, validateOrderForm, withFinalCpis } from '../raiseOrder';
import { buildBiddingSeed, inboundMessage, inboxSeed } from './seed';

const DB_KEY = 'dx-bidding-db';
// Version 4: order types SO / SP/DP / QUAL / Others, Final CPI and GM on orders, device compatibility in the specs.
// (3: DXQ- Bid IDs, N / CPI per market, custom rows.) Older demo data is replaced by a fresh seed.
const DB_VERSION = 4;
// Same switch as surveyApi: localStorage "dx-fail-rate" between 0 and 1 simulates flaky network calls.
const FAIL_RATE_KEY = 'dx-fail-rate';
// Emails pulled from the inbox per "Sync Emails" click.
const SYNC_BATCH = 2;

let db = null;

const persist = () => {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    // storage full / private mode: keep working in memory
  }
};

// DXD project numbers continue after the highest numeric survey / order number, so a raised order's
// Project ID can be used as-is when the PM creates the survey.
const nextProjectNumber = (orders) => {
  let max = 0;
  try {
    readSurveyDb().surveys.forEach((s) => {
      const n = Number(s.projectNumber);
      if (Number.isInteger(n)) max = Math.max(max, n);
    });
  } catch {
    // survey data unavailable: fall back to order numbers only
  }
  orders.forEach((o) => {
    max = Math.max(max, Number(o.projectNumber) || 0);
  });
  return max + 1;
};

/**
 * Scope of an order as it was raised: each market priced at its Final CPI (`cpi`, with the bid CPI kept as
 * `bidCpi`), the bid's fees / discounts recomputed on that, the additional services, the order value (`total`)
 * and the device compatibility. Without `finalCpi` the bid CPIs are used.
 */
const orderSnapshot = (bid, finalCpi) => {
  const specs = specsFromBid(bid);
  const priced = withFinalCpis(specs, finalCpi || defaultFinalCpis(specs));
  const bidScope = scopeRows(specs);
  const scope = scopeRows(priced).map((g, gi) => ({
    ...g,
    markets: g.markets.map((m, mi) => ({ ...m, bidCpi: bidScope[gi].markets[mi].cpi })),
  }));
  return { scope, services: quotedServices(specs), total: roundCents(specsTotal(priced)), device: specs.device };
};

// Bid email details an order carries to the Orders module.
const orderBidInfo = (bid) => ({
  subject: bid.subject,
  contactName: bid.contactName,
  contactEmail: bid.contactEmail,
  segment: bid.segment,
  bidOwner: bid.assignedTo || '',
});

// A random DXQ- Bid ID that no bid in `taken` (a Set of codes) uses yet. The new code is added to `taken`.
const uniqueBidCode = (taken) => {
  let code = randomBidCode();
  while (taken.has(code)) code = randomBidCode();
  taken.add(code);
  return code;
};

const freshDb = () => {
  const taken = new Set();
  const seeded = buildBiddingSeed({
    quoteFor: (bid) => quoteText(specsFromBid(bid)),
    codeFor: () => uniqueBidCode(taken),
    nextProjectNumber,
  });
  // Seeded orders give their GM and how far the final CPI moved from the bid CPI (cpiFactor).
  seeded.orders.forEach((o) => {
    const bid = seeded.bids.find((b) => b.id === o.bidId);
    const specs = specsFromBid(bid);
    const factor = o.cpiFactor || 1;
    delete o.cpiFactor;
    const finalCpi = Object.fromEntries(Object.entries(defaultFinalCpis(specs)).map(([k, v]) => [k, String(roundCents(Number(v) * factor))]));
    const snapshot = orderSnapshot(bid, finalCpi);
    Object.assign(o, snapshot, orderBidInfo(bid), {
      bidTotal: roundCents(specsTotal(specs)),
      gmAmount: roundCents((snapshot.total * o.gmPercent) / 100),
    });
  });
  return { version: DB_VERSION, bids: seeded.bids, orders: seeded.orders, inbox: inboxSeed() };
};

const loadDb = () => {
  if (db) return db;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.version === DB_VERSION) {
        db = parsed;
        return db;
      }
    }
  } catch {
    // corrupted or unavailable storage: fall through to a fresh seed
  }
  db = freshDb();
  persist();
  return db;
};

export const resetBiddingDemoData = () => {
  db = freshDb();
  persist();
};

const clone = (value) => JSON.parse(JSON.stringify(value));

const request = async (fn, { min = 300, max = 700 } = {}) => {
  await new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));
  let failRate = 0;
  try {
    failRate = Number(localStorage.getItem(FAIL_RATE_KEY)) || 0;
  } catch {
    failRate = 0;
  }
  if (failRate > 0 && Math.random() < failRate) {
    throw new ApiError('Network error: the server could not be reached. Please try again.', { status: 503 });
  }
  return fn(loadDb());
};

// Requests that change data are saved before they resolve.
const mutate = (fn, options) =>
  request((state) => {
    const result = fn(state);
    persist();
    return clone(result);
  }, options);

const findBid = (state, id) => {
  const bid = state.bids.find((b) => b.id === id);
  if (!bid) throw new ApiError('Bid not found. It may have been removed.', { status: 404 });
  return bid;
};

const log = (bid, who, type, text) => {
  bid.log.push({ id: uuid(), at: new Date().toISOString(), who, type, text });
};

const ordersOf = (state, bidId) => state.orders.filter((o) => o.bidId === bidId);

// Full bid as the detail workspace sees it: stored fields plus its orders.
const view = (state, bid) => {
  const orders = ordersOf(state, bid.id);
  return { ...bid, orders, orderCount: orders.length };
};

// Row shape for the Bids Q table and CSV export.
const summarize = (state, b) => ({
  id: b.id,
  code: b.code,
  client: b.client,
  contactName: b.contactName,
  contactEmail: b.contactEmail,
  subject: b.subject,
  segment: b.segment,
  assignedTo: b.assignedTo,
  status: b.status,
  statusReason: b.statusReason,
  receivedAt: b.receivedAt,
  submittedAt: b.submittedAt,
  messages: b.thread.length,
  total: specsTotal(specsFromBid(b)),
  orderCount: ordersOf(state, b.id).length,
  projectIds: ordersOf(state, b.id).map((o) => o.projectId),
});

// ---------- list / filters ----------

const squash = (v) => String(v || '').toLowerCase().replace(/\s+/g, '');

const matchesFilters = (b, f = {}) => {
  const day = toYmd(b.receivedAt);
  if (f.startDate && day < f.startDate) return false;
  if (f.endDate && day > f.endDate) return false;
  if (f.assignedTo) {
    if (f.assignedTo === UNASSIGNED ? b.assignedTo : b.assignedTo !== f.assignedTo) return false;
  }
  if (f.segment && b.segment !== f.segment) return false;
  if (f.status && b.status !== f.status) return false;
  if (f.search && f.search.trim()) {
    const q = squash(f.search);
    if (![b.code, b.client, b.subject, b.contactName, b.contactEmail].some((v) => squash(v).includes(q))) return false;
  }
  return true;
};

const inStage = (b, stage) => {
  const def = BID_STAGES.find((s) => s.value === stage);
  return !def || !def.statuses || def.statuses.includes(b.status);
};

const sortedFiltered = (state, filters) =>
  state.bids.filter((b) => matchesFilters(b, filters)).sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));

// ---------- orders ----------

// By its id or its Order ID (the DXD- project ID used in Orders page links).
const findOrder = (state, id) => {
  const order = state.orders.find((o) => o.id === id || o.projectId === id);
  if (!order) throw new ApiError('Order not found. It may have been removed.', { status: 404 });
  return order;
};

// Order as the Orders module sees it: stored fields, bid email details (from the bid for orders raised
// before they were copied onto the order), status and assignment tracking.
const orderRow = (state, o) => {
  const bid = state.bids.find((b) => b.id === o.bidId);
  return clone({
    ...o,
    subject: o.subject ?? bid?.subject ?? '',
    contactName: o.contactName ?? bid?.contactName ?? '',
    contactEmail: o.contactEmail ?? bid?.contactEmail ?? '',
    segment: o.segment ?? bid?.segment ?? '',
    bidOwner: o.bidOwner ?? bid?.assignedTo ?? '',
    bidReceivedAt: bid?.receivedAt || null,
    bidExists: Boolean(bid),
    notes: o.notes || '',
    methodology: o.methodology || '',
    project: o.project || null,
    status: orderStatus(o),
    typeLabel: orderTypeLabel(o),
    marketSummary: orderMarkets(o),
    targeting: orderTargeting(o),
    ...orderTracking(o),
  });
};

// Stores the tracking fields (rebuilt for older orders) on the order before it records a new event.
const startTracking = (order) => {
  const t = orderTracking(order);
  order.history = t.history.slice();
  order.firstAssignedAt = t.firstAssignedAt;
  order.assignDurationMs = t.assignDurationMs;
};

const matchesOrderFilters = (o, f = {}) => {
  const day = toYmd(o.receivedAt);
  if (f.startDate && day < f.startDate) return false;
  if (f.endDate && day > f.endDate) return false;
  if (f.pmName) {
    if (f.pmName === UNASSIGNED ? o.pmName : o.pmName !== f.pmName) return false;
  }
  if (f.orderType && o.orderType !== f.orderType) return false;
  if (f.status && o.status !== f.status) return false;
  if (f.search && f.search.trim()) {
    const q = squash(f.search);
    const fields = [
      o.projectId,
      o.bidCode,
      o.client,
      o.subject,
      o.contactName,
      o.contactEmail,
      o.methodology,
      o.project?.projectName,
      ...o.marketSummary.flatMap((m) => [m.code, m.name]),
      ...o.targeting.groups,
    ];
    if (!fields.some((v) => squash(v).includes(q))) return false;
  }
  return true;
};

// Newest orders first, like the Bids Q.
const filteredOrders = (state, filters) =>
  state.orders
    .map((o) => orderRow(state, o))
    .filter((o) => matchesOrderFilters(o, filters))
    .sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));

// Responsiveness summary of a set of orders. Time to assign = order generated → first PM assignment.
const orderStats = (rows) => {
  const durations = rows.map((o) => o.assignDurationMs).filter(Number.isFinite);
  const waiting = rows.filter((o) => !o.pmName);
  return {
    total: rows.length,
    unassigned: waiting.length,
    assigned: rows.length - waiting.length,
    timedCount: durations.length,
    avgAssignMs: durations.length ? durations.reduce((sum, d) => sum + d, 0) / durations.length : null,
    fastestAssignMs: durations.length ? Math.min(...durations) : null,
    slowestAssignMs: durations.length ? Math.max(...durations) : null,
    oldestWaitingSince: waiting.map((o) => o.waitingSince).sort()[0] || null,
  };
};

// ---------- validation ----------

const requireText = (value, message, field) => {
  if (!String(value || '').trim()) throw new ApiError(message, { field });
};

const newBid = (state, { client, contactName, contactEmail, subject, segment, assignedTo, receivedAt, thread }) => {
  return {
    id: uuid(),
    code: uniqueBidCode(new Set(state.bids.map((b) => b.code))),
    client,
    contactName,
    contactEmail,
    subject,
    segment,
    assignedTo,
    status: BID_STATUS.IN_PROGRESS,
    statusReason: '',
    receivedAt,
    submittedAt: null,
    thread,
    specs: emptySpecs(),
    log: [],
  };
};

const setBidStatus = (bid, status, reason, who) => {
  const before = statusText(bid.status, bid.statusReason);
  bid.status = status;
  bid.statusReason = needsReason(status) ? reason : '';
  if (status === BID_STATUS.SUBMITTED && !bid.submittedAt) bid.submittedAt = new Date().toISOString();
  const after = statusText(bid.status, bid.statusReason);
  if (before !== after) log(bid, who, 'status', `Status changed from ${before} to ${after}`);
};

export const biddingApi = {
  // stageCounts are computed before the stage filter so every quick-filter pill can show its size.
  list: ({ filters = {}, stage = '', page = 1, pageSize = 10 } = {}) =>
    request((state) => {
      const all = sortedFiltered(state, filters);
      const stageCounts = Object.fromEntries(BID_STAGES.map((s) => [s.value, all.filter((b) => inStage(b, s.value)).length]));
      const rows = stage ? all.filter((b) => inStage(b, stage)) : all;
      const start = (page - 1) * pageSize;
      return { items: rows.slice(start, start + pageSize).map((b) => summarize(state, b)), total: rows.length, stageCounts };
    }),

  exportAll: ({ filters, stage = '' } = {}) =>
    request((state) =>
      sortedFiltered(state, filters)
        .filter((b) => inStage(b, stage))
        .map((b) => summarize(state, b)),
    ),

  get: (id) => request((state) => clone(view(state, findBid(state, id))), { min: 250, max: 550 }),

  // Logs a bid by hand, as if the email had just arrived at the sales inbox. The DataXing Sales DL is always in CC.
  create: (payload, who) =>
    mutate((state) => {
      requireText(payload.client, 'Client is required.', 'client');
      if (!isEmail(payload.contactEmail)) throw new ApiError('Enter a valid sender email.', { field: 'contactEmail' });
      const ccError = emailListError(payload.cc);
      if (ccError) throw new ApiError(ccError, { field: 'cc' });
      requireText(payload.subject, 'Subject is required.', 'subject');
      requireText(payload.body, 'Paste the client brief.', 'body');
      if (!SEGMENTS.includes(payload.segment)) throw new ApiError('Choose a segment.', { field: 'segment' });
      if (payload.assignedTo && !BID_OWNERS.includes(payload.assignedTo)) throw new ApiError('Unknown assignee.', { field: 'assignedTo' });
      const at = new Date().toISOString();
      const name = String(payload.contactName || '').trim() || payload.contactEmail.trim();
      const bid = newBid(state, {
        client: payload.client.trim(),
        contactName: name,
        contactEmail: payload.contactEmail.trim(),
        subject: payload.subject.trim(),
        segment: payload.segment,
        assignedTo: payload.assignedTo || '',
        receivedAt: at,
        thread: [
          {
            id: uuid(),
            direction: 'in',
            from: { name, email: payload.contactEmail.trim() },
            to: [BIDS_INBOX],
            cc: withSalesCc(parseEmailList(payload.cc), [payload.contactEmail.trim()]),
            at,
            subject: payload.subject.trim(),
            body: payload.body.trim(),
            attachments: [],
          },
        ],
      });
      log(bid, who, 'received', `Bid logged by ${who}`);
      if (bid.assignedTo) log(bid, who, 'assign', `Assigned to ${bid.assignedTo}`);
      state.bids.push(bid);
      return view(state, bid);
    }),

  // Simulates pulling new bid emails from the sales inbox. Resolves with the bids that were added.
  syncInbox: (who) =>
    mutate(
      (state) => {
        const batch = state.inbox.splice(0, SYNC_BATCH);
        const now = Date.now();
        return batch.map((email, i) => {
          const at = new Date(now - (batch.length - i) * 60000).toISOString();
          const message = { ...inboundMessage({ ...email, at }), id: uuid() };
          const bid = newBid(state, {
            client: email.client,
            contactName: message.from.name,
            contactEmail: message.from.email,
            subject: email.subject,
            segment: email.segment,
            assignedTo: '',
            receivedAt: at,
            thread: [message],
          });
          log(bid, who, 'received', `Bid email synced from ${BIDS_INBOX}`);
          state.bids.push(bid);
          return summarize(state, bid);
        });
      },
      { min: 700, max: 1200 },
    ),

  assign: (id, owner, who) =>
    mutate((state) => {
      const bid = findBid(state, id);
      const next = owner || '';
      if (next && !BID_OWNERS.includes(next)) throw new ApiError('Unknown assignee.');
      if (bid.assignedTo !== next) {
        bid.assignedTo = next;
        log(bid, who, 'assign', next ? `Assigned to ${next}` : 'Unassigned');
      }
      return view(state, bid);
    }),

  // Segment from the Bid details card. Saved specs keep their values; suggested CPIs follow the new segment.
  setSegment: (id, segment, who) =>
    mutate((state) => {
      const bid = findBid(state, id);
      if (!SEGMENTS.includes(segment)) throw new ApiError('Choose a segment.', { field: 'segment' });
      if (bid.segment !== segment) {
        log(bid, who, 'specs', `Segment changed from ${bid.segment} to ${segment}`);
        bid.segment = segment;
      }
      return view(state, bid);
    }),

  setStatus: (id, status, reason, who) =>
    mutate((state) => {
      const bid = findBid(state, id);
      if (!BID_STATUSES.includes(status)) throw new ApiError('Unknown status.');
      const why = String(reason || '').trim();
      if (needsReason(status) && !why) throw new ApiError('Please give a reason.', { field: 'reason' });
      if (status === BID_STATUS.ORDERED && !ordersOf(state, id).length) {
        throw new ApiError('Raise an order on the Project tab to mark this bid Ordered.', { status: 409 });
      }
      setBidStatus(bid, status, why, who);
      return view(state, bid);
    }),

  // The rate card is assigned by the system: whatever rateCardId the client sends is ignored.
  saveSpecs: (id, specs, who) =>
    mutate((state) => {
      const bid = findBid(state, id);
      const rows = (Array.isArray(specs.rows) ? specs.rows : []).map(normalizeRow);
      const next = {
        segment: specs.segment,
        rateCardId: bid.specs?.rateCardId || DEFAULT_RATE_CARD,
        include: { ...DEFAULT_INCLUDE, ...(specs.include || {}) },
        rows,
        columns: (Array.isArray(specs.columns) ? specs.columns : []).map((c) => normalizeColumn(c, rows)),
        fieldworkDays: String(specs.fieldworkDays ?? '').trim(),
        device: normalizeDevice(specs.device),
        services: (Array.isArray(specs.services) ? specs.services : []).map(normalizeService).filter((sv) => !isBlankService(sv)),
      };
      const shapeError = specsShapeError(next);
      if (shapeError) throw new ApiError(shapeError);
      if (Object.keys(validateSpecs(next)).length) throw new ApiError('Some specs need attention.', { field: 'specs' });
      if (bid.segment !== next.segment) log(bid, who, 'specs', `Segment changed from ${bid.segment} to ${next.segment}`);
      bid.segment = next.segment;
      bid.specs = {
        rateCardId: next.rateCardId,
        include: next.include,
        rows: next.rows,
        columns: next.columns,
        fieldworkDays: next.fieldworkDays,
        device: next.device,
        services: next.services,
      };
      const groups = next.columns.length;
      const markets = next.columns.reduce((sum, c) => sum + c.markets.length, 0);
      log(
        bid,
        who,
        'specs',
        `Specs saved: ${groups} target group${groups === 1 ? '' : 's'}, ${markets} market${markets === 1 ? '' : 's'}, total ${formatUsd(specsTotal(specsFromBid(bid)))}`,
      );
      return view(state, bid);
    }),

  // Sends a reply / forward from the sales inbox. With markSubmitted the bid moves to Bid Submitted.
  // `message.html` is the editor's HTML body: the stored email keeps the full HTML document (`html`) and its
  // plain-text fallback (`body`), which a mail backend sends together as multipart/alternative.
  // The subject is always rebuilt as "Re: <subject> || (DXQ-…)" ("Fwd:" for a forward), and DEFAULT_SALES_CC is
  // always copied (once, and not when it is already in To).
  sendEmail: (id, message, { markSubmitted = false } = {}, who) =>
    mutate(
      (state) => {
        const bid = findBid(state, id);
        const toError = emailListError(message.to, { required: true });
        if (toError) throw new ApiError(toError, { field: 'to' });
        const ccError = emailListError(message.cc);
        if (ccError) throw new ApiError(ccError, { field: 'cc' });
        const subject = buildQuoteSubject(message.subject, bid, { forward: message.mode === 'forward' });
        if (!subject) throw new ApiError('Subject is required.', { field: 'subject' });
        const content = buildEmailContent(String(message.html ?? ''), subject);
        if (!content.text) throw new ApiError('Write a message before sending.', { field: 'body' });
        if (markSubmitted && bid.status === BID_STATUS.ORDERED) {
          throw new ApiError('This bid is already Ordered.', { status: 409 });
        }
        const to = parseEmailList(message.to);
        bid.thread.push({
          id: uuid(),
          direction: 'out',
          from: { name: BIDS_INBOX_NAME, email: BIDS_INBOX },
          to,
          cc: outgoingCc(message.to, message.cc),
          at: new Date().toISOString(),
          subject,
          body: content.text,
          html: content.html,
          attachments: [],
          sentBy: who,
        });
        log(bid, who, 'email', `${message.mode === 'forward' ? 'Email forwarded' : 'Reply sent'} to ${to.join(', ')}`);
        if (markSubmitted) setBidStatus(bid, BID_STATUS.SUBMITTED, '', who);
        return view(state, bid);
      },
      { min: 600, max: 1000 },
    ),

  // PM order queue on the Project tab: every order, oldest first.
  listOrders: () =>
    request(
      (state) =>
        state.orders
          .slice()
          .sort((a, b) => (a.receivedAt < b.receivedAt ? -1 : 1))
          .map((o) => orderRow(state, o)),
      { min: 250, max: 500 },
    ),

  // Orders page. stageCounts and stats cover every order matching the filters (before the stage pill),
  // so the pills show their sizes and the summary shows the PM team's responsiveness for that selection.
  listOrderPage: ({ filters = {}, stage = '', page = 1, pageSize = 10 } = {}) =>
    request((state) => {
      const all = filteredOrders(state, filters);
      const stageCounts = Object.fromEntries(ORDER_STAGES.map((s) => [s.value, all.filter((o) => inOrderStage(o, s.value)).length]));
      const rows = all.filter((o) => inOrderStage(o, stage));
      const start = (page - 1) * pageSize;
      return { items: rows.slice(start, start + pageSize), total: rows.length, stageCounts, stats: orderStats(all) };
    }),

  exportOrders: ({ filters, stage = '' } = {}) => request((state) => filteredOrders(state, filters).filter((o) => inOrderStage(o, stage))),

  getOrder: (orderId) => request((state) => orderRow(state, findOrder(state, orderId)), { min: 200, max: 450 }),

  setOrderNotes: (orderId, notes, who) =>
    mutate((state) => {
      const order = findOrder(state, orderId);
      const text = String(notes || '').trim();
      if (text !== (order.notes || '')) {
        startTracking(order);
        order.notes = text;
        order.history.push({ id: uuid(), type: 'notes', at: new Date().toISOString(), who });
        const bid = state.bids.find((b) => b.id === order.bidId);
        if (bid) log(bid, who, 'order', text ? `PM notes on order ${order.projectId} updated` : `PM notes on order ${order.projectId} cleared`);
      }
      return orderRow(state, order);
    }),

  // Orders below MIN_ORDER_VALUE_USD need approval before they can be raised. The request is made for the order
  // value at the Final CPIs entered so far; an approval covers orders of that value or more. A backend should only
  // let the named approver decide (the demo has a single user, who can act as the approver).
  requestOrderApproval: (id, { amount, approver, reason }, who) =>
    mutate((state) => {
      const bid = findBid(state, id);
      const value = roundCents(Number(amount));
      if (!Number.isFinite(value) || value < 0) throw new ApiError('Enter the order value to approve.', { field: 'amount' });
      if (value >= MIN_ORDER_VALUE_USD) throw new ApiError(`Orders of ${formatUsd(MIN_ORDER_VALUE_USD)} or more do not need approval.`);
      if (!ORDER_APPROVERS.includes(approver)) throw new ApiError('Choose who should approve.', { field: 'approver' });
      requireText(reason, 'Give a reason for raising an order below the minimum.', 'reason');
      bid.orderApproval = {
        id: uuid(),
        status: 'pending',
        amount: value,
        approver,
        reason: String(reason).trim(),
        requestedBy: who,
        requestedAt: new Date().toISOString(),
        decidedAt: null,
        decisionNote: '',
      };
      log(bid, who, 'order', `Approval requested from ${approver} to raise an order of ${formatUsd(value)} (below the ${formatUsd(MIN_ORDER_VALUE_USD)} minimum)`);
      return view(state, bid);
    }),

  decideOrderApproval: (id, { approve, note = '' }, who) =>
    mutate((state) => {
      const bid = findBid(state, id);
      const approval = bid.orderApproval;
      if (!approval || approval.status !== 'pending') throw new ApiError('There is no approval request waiting for a decision.', { status: 409 });
      approval.status = approve ? 'approved' : 'rejected';
      approval.decidedAt = new Date().toISOString();
      approval.decisionNote = String(note || '').trim();
      approval.recordedBy = who;
      log(
        bid,
        who,
        'order',
        `${approval.approver} ${approve ? 'approved' : 'rejected'} raising an order of ${formatUsd(approval.amount)}${approval.decisionNote ? ` (${approval.decisionNote})` : ''}`,
      );
      return view(state, bid);
    }),

  withdrawOrderApproval: (id, who) =>
    mutate((state) => {
      const bid = findBid(state, id);
      if (bid.orderApproval) {
        log(bid, who, 'order', `Approval request for ${formatUsd(bid.orderApproval.amount)} withdrawn`);
        bid.orderApproval = null;
      }
      return view(state, bid);
    }),

  // Hands the bid over to the PM team: generates the order's DXD project ID automatically and marks the bid Ordered.
  // The order is priced at the Final CPI of each market (form: see raiseOrder.js) and records the GM. Below the
  // minimum order value it needs an approved request first, which the order then keeps.
  // Orders start unassigned; the PM team picks them up from the queue.
  raiseOrder: (id, form = {}, who) =>
    mutate(
      (state) => {
        const bid = findBid(state, id);
        const specs = specsFromBid(bid);
        if (!specs.columns.length || Object.keys(validateSpecs(specs, { complete: true })).length) {
          throw new ApiError('Complete LOI, IR, markets, and N and CPI for each market on the Specs tab first.', { status: 422 });
        }
        const errors = validateOrderForm(specs, form);
        ['orderType', 'methodology', 'gm'].forEach((field) => {
          if (errors[field]) throw new ApiError(errors[field], { field });
        });
        if (Object.keys(errors).length) throw new ApiError('Enter a final CPI above 0 for every market.', { field: 'finalCpi' });

        const finalCpi = Object.fromEntries(Object.keys(defaultFinalCpis(specs)).map((k) => [k, String(Number(form.finalCpi[k]))]));
        const pricing = orderPricing(specs, { finalCpi, gm: form.gm });
        const approval = bid.orderApproval || null;
        const check = approvalState(approval, pricing.value);
        const min = formatUsd(MIN_ORDER_VALUE_USD);
        const blocked = {
          none: `Orders below ${min} need approval. Request approval for ${formatUsd(pricing.value)} first.`,
          pending: `The approval request is still waiting for ${approval?.approver}.`,
          rejected: `${approval?.approver} rejected the approval request. Request approval again or change the final CPIs.`,
          outdated: `The approval covers orders of ${formatUsd(approval?.amount)} or more; this order is ${formatUsd(pricing.value)}. Request approval again.`,
        }[check];
        if (blocked) throw new ApiError(blocked, { status: 422, field: 'approval' });

        const now = new Date().toISOString();
        const number = nextProjectNumber(state.orders);
        const order = {
          id: uuid(),
          projectNumber: String(number),
          projectId: `${PROJECT_ID_PREFIX}${number}`,
          bidId: bid.id,
          bidCode: bid.code,
          client: bid.client,
          ...orderBidInfo(bid),
          orderType: form.orderType,
          methodology: form.orderType === ORDER_TYPE_OTHERS ? String(form.methodology).trim() : '',
          gmPercent: pricing.gmPercent,
          gmAmount: pricing.gmAmount,
          bidTotal: pricing.bidValue,
          approval: check === 'approved' ? clone(approval) : null,
          pmName: '',
          notes: String(form.notes || '').trim(),
          receivedAt: now,
          assignedAt: null,
          firstAssignedAt: null,
          assignDurationMs: null,
          raisedBy: who,
          project: null,
          history: [{ id: uuid(), type: 'created', at: now, who }],
          ...orderSnapshot(bid, finalCpi),
        };
        state.orders.push(order);
        // A request belongs to the order it was made for: the next order starts without one.
        bid.orderApproval = null;
        log(
          bid,
          who,
          'order',
          `Order ${order.projectId} raised (${orderTypeLabel(order)}, ${formatUsd(order.total)}, GM ${order.gmPercent}%) and sent to the PM queue`,
        );
        setBidStatus(bid, BID_STATUS.ORDERED, '', who);
        return { bid: view(state, bid), order: orderRow(state, order) };
      },
      { min: 600, max: 1000 },
    ),

  // Records the survey project the PM created from the order (Surveys > Create Survey, prefilled from the order).
  linkOrderProject: (orderId, { surveyId, projectId, projectName } = {}, who) =>
    mutate((state) => {
      const order = findOrder(state, orderId);
      requireText(surveyId, 'The survey is missing.');
      startTracking(order);
      const now = new Date().toISOString();
      order.project = { surveyId, projectId, projectName, createdAt: now, createdBy: who };
      order.history.push({ id: uuid(), type: 'project', at: now, who, projectId, projectName });
      const bid = state.bids.find((b) => b.id === order.bidId);
      if (bid) log(bid, who, 'order', `Project ${projectId} (${projectName}) created from order ${order.projectId}`);
      return orderRow(state, order);
    }),

  // Assigns (or unassigns, with an empty pmName) an order. Every change is added to the order's history;
  // the first assignment also records how long after the order was generated it happened (time to assign).
  assignOrder: (orderId, pmName, who) =>
    mutate((state) => {
      const order = findOrder(state, orderId);
      if (pmName && !PM_NAMES.includes(pmName)) throw new ApiError('Unknown PM.');
      const previous = order.pmName || '';
      if (previous !== pmName) {
        const now = new Date().toISOString();
        startTracking(order);
        const first = Boolean(pmName) && !order.firstAssignedAt;
        order.pmName = pmName;
        order.assignedAt = pmName ? now : null;
        if (first) {
          order.firstAssignedAt = now;
          order.assignDurationMs = msBetween(order.receivedAt, now);
        }
        const type = !pmName ? 'unassigned' : previous ? 'reassigned' : 'assigned';
        order.history.push({ id: uuid(), type, at: now, who, pmName, from: previous });
        const bid = state.bids.find((b) => b.id === order.bidId);
        if (bid) {
          let text = `Order ${order.projectId} unassigned`;
          if (pmName) text = `Order ${order.projectId} ${previous ? `reassigned from ${previous} to ${pmName}` : `assigned to ${pmName}`}`;
          log(bid, who, 'order', text);
        }
      }
      return orderRow(state, order);
    }),
};
