// Mock REST layer for the Bidding module (bid emails, specs, replies and PM orders).
// Persists to its own localStorage key and simulates latency like surveyApi, so every screen goes through
// real loading / success / error paths. To connect a backend (e.g. the xing@dataxing.com email sync),
// keep these function signatures and replace each request(...) body with a fetch call.
import { ApiError, readDb as readSurveyDb } from '../../api/surveyApi';
import { COUNTRIES, PM_NAMES, PROJECT_ID_PREFIX, countryName } from '../../data/constants';
import {
  ASSIGNMENT_LOCKED,
  PM_NOTES_LOCKED,
  SALES_READ_ONLY,
  canApproveOrders,
  canAssignBid,
  canEditBids,
  canEditPmNotes,
  pmEmail,
  userByName,
} from '../../data/users';
import { formatDateTime, toYmd } from '../../utils/format';
import { uuid } from '../../utils/ids';
import {
  BASE_CURRENCY,
  BID_OWNERS,
  BID_STAGES,
  BID_STATUS,
  BID_STATUSES,
  BIDS_INBOX,
  BIDS_INBOX_NAME,
  CLOSED_LOCKED,
  DOCUMENT_TYPES,
  LEGACY_CLOSED_STATUSES,
  MAX_DOCUMENTS,
  MAX_TARGET_GROUPS,
  MIN_ORDER_VALUE_USD,
  ORDER_APPROVERS,
  ORDER_TYPE_OTHERS,
  UNASSIGNED,
  isClosedBid,
  needsReason,
  normalizeDevices,
  normalizeSegments,
  segmentLabel,
} from '../constants';
import { DEFAULT_RATE_CARD } from '../rateCards';
import {
  DEFAULT_INCLUDE,
  emptySpecs,
  groupsForSegments,
  normalizeColumn,
  normalizeRow,
  isBlankService,
  normalizeService,
  quotedServices,
  quoteText,
  scopeRows,
  settleOverallN,
  specsFromBid,
  specsSegments,
  specsShapeError,
  specsTotal,
  validateSpecs,
} from '../specs';
import { emailListError, formatMoney, isEmail, isNewBid, outgoingCc, parseEmailList, randomBidCode, statusText, withSalesCc } from '../format';
import { buildEmailContent, buildQuoteSubject, refsInSubject } from '../quoteEmail';
import { assignmentEmail } from '../assignmentEmail';
import {
  MARKET_SOURCE,
  ORDER_STAGES,
  inOrderStage,
  lastDayOrders,
  msBetween,
  orderCountryCodes,
  orderMarkets,
  orderStatus,
  orderTargeting,
  orderTracking,
  orderTypeLabel,
  originalCodes,
} from '../orders';
import {
  approvalState,
  bidTotal,
  blankOrderForm,
  formatBidTotal,
  orderForm,
  orderLines,
  orderPricing,
  roundCents,
  specsInCurrency,
  usdInCurrency,
  validateOrderForm,
  withOrderValues,
} from '../raiseOrder';
import { currencyCode, currencyFields, exchangeRate, isForeign, rateLabel } from '../currency';
import { closingEmail, isUnreadReply, replySnippet } from '../reply';
import { ackDuration, acknowledgementEmail, acknowledgementsOf, canAcknowledge, latestAck } from '../acknowledgement';
import { DEMO_REPLY, buildBiddingSeed, inboundMessage, inboxSeed } from './seed';

const DB_KEY = 'dx-bidding-db';
// Version 5: several segments per target group, overall N, device checkboxes, order currency / documents /
// additional countries, tracked client replies. Older demo data is replaced by a fresh seed.
const DB_VERSION = 5;
// Same switch as surveyApi: localStorage "dx-fail-rate" between 0 and 1 simulates flaky network calls.
const FAIL_RATE_KEY = 'dx-fail-rate';
// Emails pulled from the inbox per "Sync Emails" click.
const SYNC_BATCH = 2;
// Demo only: how long after a quote is sent the client answers on the same thread.
const DEMO_REPLY_DELAY_MS = 30000;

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
 * Scope of an order as it was raised (form: see raiseOrder.js), in the order currency: each market at its final N
 * and CPI (the bid's are kept as `bidN` / `bidCpi`), the bid's fees / discounts, the additional services, the order
 * value and the devices.
 */
const orderSnapshot = (bid, form) => {
  const specs = specsFromBid(bid);
  const ordered = withOrderValues(specs, form);
  const bidLines = orderLines(specs, form);
  const pricing = orderPricing(specs, form);
  let i = 0;
  const scope = scopeRows(ordered).map((g) => ({
    ...g,
    markets: g.markets.map((m) => {
      const line = bidLines[i++];
      return { ...m, bidN: line.bidN, bidCpi: line.bidCpi };
    }),
  }));
  return {
    scope,
    services: quotedServices(ordered),
    devices: specs.devices,
    currency: pricing.currency,
    fxRate: pricing.rate,
    total: pricing.value,
    totalUsd: pricing.valueUsd,
    bidTotal: pricing.bidValue,
  };
};

// Bid email details an order carries to the Orders module.
const orderBidInfo = (bid) => ({
  subject: bid.subject,
  contactName: bid.contactName,
  contactEmail: bid.contactEmail,
  segments: bid.segments,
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
    // Seeded replies quote the bid in its own currency, like the HTML quotes.
    quoteFor: (bid) => {
      const specs = specsFromBid(bid);
      const priced = specsInCurrency(specs);
      return priced ? quoteText(priced, currencyCode(specs)) : '';
    },
    codeFor: () => uniqueBidCode(taken),
    nextProjectNumber,
  });
  // Seeded orders give their currency and how far the final CPI moved from the bid CPI (cpiFactor).
  seeded.orders.forEach((o) => {
    const bid = seeded.bids.find((b) => b.id === o.bidId);
    const form = { ...blankOrderForm(), currency: o.currency, fxRate: o.fxRate };
    if (o.cpiFactor !== 1) {
      form.cpi = Object.fromEntries(orderLines(specsFromBid(bid), form).map((l) => [l.key, String(roundCents(l.bidCpi * o.cpiFactor))]));
    }
    delete o.cpiFactor;
    Object.assign(o, orderSnapshot(bid, form), orderBidInfo(bid));
  });
  return { version: DB_VERSION, bids: seeded.bids, orders: seeded.orders, inbox: inboxSeed(), replies: seeded.replies };
};

const loadDb = () => {
  if (db) return db;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.version === DB_VERSION) {
        db = parsed;
        // Bid Lost and Bid Rejected became one status: bids saved before that are read as Bid Lost / Rejected / Passed.
        const legacy = db.bids.filter((b) => LEGACY_CLOSED_STATUSES.includes(b.status));
        if (legacy.length) {
          legacy.forEach((b) => {
            b.status = BID_STATUS.CLOSED;
          });
          persist();
        }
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

// What each role may change (see data/users.js). A backend must check the signed-in user, not a name.
const requireSales = (who) => {
  const user = userByName(who);
  if (!canEditBids(user)) throw new ApiError(SALES_READ_ONLY, { status: 403 });
  return user;
};

const log = (bid, who, type, text) => {
  bid.log.push({ id: uuid(), at: new Date().toISOString(), who, type, text });
};

const ordersOf = (state, bidId) => state.orders.filter((o) => o.bidId === bidId);

// A bid marked Bid Lost / Rejected / Passed has stopped: its specs, orders and projects cannot move on.
const requireOpen = (bid) => {
  if (isClosedBid(bid)) throw new ApiError(CLOSED_LOCKED, { status: 409 });
};

// Adds an email sent to the client by the system (acknowledgement, closing email) to the bid's thread, as a reply
// to the client's latest email. `email` is { to, cc, subject, html, text }; `extra` marks what it is.
const pushClientNotice = (bid, who, email, extra = {}) => {
  const message = {
    id: uuid(),
    direction: 'out',
    from: { name: BIDS_INBOX_NAME, email: BIDS_INBOX },
    to: email.to,
    cc: email.cc,
    at: new Date().toISOString(),
    subject: email.subject,
    body: email.text,
    html: email.html,
    attachments: [],
    sentBy: who,
    inReplyTo: bid.thread.filter((m) => m.direction === 'in').pop()?.id || null,
    ...extra,
  };
  bid.thread.push(message);
  return message;
};

// Full bid as the detail workspace sees it: stored fields plus its orders.
const view = (state, bid) => {
  const orders = ordersOf(state, bid.id);
  return { ...bid, orders, orderCount: orders.length };
};

// Row shape for the Bids Q table and CSV export.
// What a bid is worth, for the bid list: in its currency, with the currency's code, and in USD.
const bidValues = (specs) => ({ currency: currencyCode(specs), total: bidTotal(specs), totalUsd: roundCents(specsTotal(specs)) });

const summarize = (state, b, who) => ({
  id: b.id,
  code: b.code,
  client: b.client,
  contactName: b.contactName,
  contactEmail: b.contactEmail,
  subject: b.subject,
  segments: b.segments,
  assignedTo: b.assignedTo,
  isNew: isNewBid(b),
  status: b.status,
  statusReason: b.statusReason,
  receivedAt: b.receivedAt,
  submittedAt: b.submittedAt,
  messages: b.thread.length,
  unreadReplies: b.thread.filter((m) => isUnreadReply(m, who)).length,
  // The acknowledgements sent to the client (see acknowledgement.js): the latest commitment and how many were sent.
  acknowledgements: acknowledgementsOf(b).map(({ id, at, who: by, label, minutes, dueAt }) => ({ id, at, who: by, label, minutes, dueAt })),
  acknowledged: Boolean(latestAck(b)),
  // The bid value in the bid's currency (NaN while it has no rate), and in USD.
  ...bidValues(specsFromBid(b)),
  orderCount: ordersOf(state, b.id).length,
  projectIds: ordersOf(state, b.id).map((o) => o.projectId),
});

// ---------- client replies ----------

const replyListeners = new Set();

// Runs `fn` whenever client replies arrive or are opened. Returns the function that stops it.
export const subscribeToReplies = (fn) => {
  replyListeners.add(fn);
  return () => replyListeners.delete(fn);
};

const repliesChanged = () => replyListeners.forEach((fn) => fn());

// A client reply as notifications show it.
const replyItem = (state, bid, message) => ({
  id: message.id,
  bidId: bid.id,
  code: bid.code,
  projectIds: ordersOf(state, bid.id).map((o) => o.projectId),
  client: bid.client,
  assignedTo: bid.assignedTo,
  from: message.from.name,
  snippet: replySnippet(message.body),
  at: message.at,
});

// The bid an email belongs to: the one whose DXQ- ID, or the DXD- ID of one of its orders, is in the subject.
const bidForSubject = (state, subject) => {
  const refs = refsInSubject(subject);
  return state.bids.find((b) => refs.includes(b.code) || ordersOf(state, b.id).some((o) => refs.includes(o.projectId)));
};

// Adds the client replies that have arrived to their bid's thread. Resolves with one replyItem per reply.
const deliverReplies = (state, now = Date.now()) => {
  const due = state.replies.filter((r) => new Date(r.dueAt).getTime() <= now);
  if (!due.length) return [];
  state.replies = state.replies.filter((r) => !due.includes(r));
  return due.flatMap((r) => {
    const bid = bidForSubject(state, r.message.subject);
    if (!bid) return [];
    const message = { ...r.message, id: uuid(), reply: true, readBy: [] };
    bid.thread.push(message);
    log(bid, 'Inbox sync', 'reply', `Client reply received from ${message.from.name}`);
    return [replyItem(state, bid, message)];
  });
};

// Demo only: the client answers a submitted quote once, by replying to it (so with its subject).
const queueDemoReply = (state, bid, subject) => {
  const pending = state.replies.some((r) => bidForSubject(state, r.message.subject) === bid);
  if (pending || bid.thread.some((m) => m.reply)) return;
  const dueAt = new Date(Date.now() + DEMO_REPLY_DELAY_MS).toISOString();
  state.replies.push({
    id: uuid(),
    dueAt,
    message: {
      direction: 'in',
      from: { name: bid.contactName, email: bid.contactEmail },
      to: [BIDS_INBOX],
      cc: [],
      at: dueAt,
      subject,
      body: `${DEMO_REPLY}\n${bid.contactName}`,
      attachments: [],
    },
  });
};

const markRead = (bid, who) => {
  const unread = bid.thread.filter((m) => isUnreadReply(m, who));
  unread.forEach((m) => m.readBy.push(who));
  return unread.length;
};

// ---------- list / filters ----------

const squash = (v) => String(v || '').toLowerCase().replace(/\s+/g, '');

const matchesFilters = (state, b, f = {}) => {
  const day = toYmd(b.receivedAt);
  if (f.startDate && day < f.startDate) return false;
  if (f.endDate && day > f.endDate) return false;
  if (f.assignedTo) {
    if (f.assignedTo === UNASSIGNED ? b.assignedTo : b.assignedTo !== f.assignedTo) return false;
  }
  if (f.segment && !b.segments.includes(f.segment)) return false;
  if (f.status && b.status !== f.status) return false;
  if (f.search && f.search.trim()) {
    const q = squash(f.search);
    const fields = [b.code, b.client, b.subject, b.contactName, b.contactEmail, ...ordersOf(state, b.id).map((o) => o.projectId)];
    if (!fields.some((v) => squash(v).includes(q))) return false;
  }
  return true;
};

const inStage = (b, stage) => {
  const def = BID_STAGES.find((s) => s.value === stage);
  return !def || !def.statuses || def.statuses.includes(b.status);
};

const sortedFiltered = (state, filters) =>
  state.bids.filter((b) => matchesFilters(state, b, filters)).sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));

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
    segments: o.segments ?? bid?.segments ?? [],
    bidOwner: o.bidOwner ?? bid?.assignedTo ?? '',
    bidReceivedAt: bid?.receivedAt || null,
    bidExists: Boolean(bid),
    // The bid was marked Bid Lost / Rejected / Passed: no project can be created from the order.
    bidClosed: isClosedBid(bid),
    notes: o.notes || '',
    methodology: o.methodology || '',
    currency: o.currency || BASE_CURRENCY,
    documents: o.documents || [],
    additionalMarkets: o.additionalMarkets || [],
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
  if (f.country && !orderCountryCodes(o).includes(f.country)) return false;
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
      ...orderCountryCodes(o).flatMap((code) => [code, countryName(code)]),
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

const newBid = (state, { client, contactName, contactEmail, subject, segments, assignedTo, receivedAt, thread }) => {
  return {
    id: uuid(),
    code: uniqueBidCode(new Set(state.bids.map((b) => b.code))),
    client,
    contactName,
    contactEmail,
    subject,
    segments,
    assignedTo,
    // When the bid was first assigned: from then on it is no longer a new bid.
    firstAssignedAt: assignedTo ? receivedAt : null,
    status: BID_STATUS.IN_PROGRESS,
    statusReason: '',
    receivedAt,
    submittedAt: null,
    thread,
    specs: emptySpecs(segments),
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
  // When the bid stopped, and who stopped it (cleared when it is reopened).
  if (status !== BID_STATUS.CLOSED) {
    bid.closedAt = null;
    bid.closedBy = null;
  } else if (!bid.closedAt) {
    bid.closedAt = new Date().toISOString();
    bid.closedBy = who;
  }
};

const requireAssigned = (bid) => {
  if (!bid.assignedTo) throw new ApiError('Assign the bid to a team member before raising an order.', { status: 409, field: 'assignedTo' });
};

// Document details stored on the order; the files themselves are in fileStore.js.
const cleanDocuments = (documents) => {
  const list = Array.isArray(documents) ? documents : [];
  if (list.length > MAX_DOCUMENTS) throw new ApiError(`Up to ${MAX_DOCUMENTS} documents are allowed.`, { field: 'documents' });
  if (list.some((d) => !DOCUMENT_TYPES.includes(d.type))) throw new ApiError('Choose what each document is.', { field: 'documents' });
  return list.map(({ id, name, size, mime, type }) => ({ id, name, size, mime, type }));
};

// ---------- additional countries ----------

const additionalMarketsOf = (order) => {
  if (!order.additionalMarkets) order.additionalMarkets = [];
  return order.additionalMarkets;
};

// Records a change of the order's additional countries on its timeline and on the bid's log, with both IDs.
const logMarkets = (state, order, who, action, codes, source = MARKET_SOURCE.BIDDING) => {
  order.history.push({ id: uuid(), type: 'markets', at: new Date().toISOString(), who, action, codes, source });
  const bid = state.bids.find((b) => b.id === order.bidId);
  if (!bid) return;
  const names = codes.map(countryName).join(', ');
  const where = source === MARKET_SOURCE.PROJECT ? 'in the project setup of' : 'on';
  log(bid, who, 'order', `Additional countr${codes.length === 1 ? 'y' : 'ies'} ${action} ${where} ${order.projectId} (${order.bidCode}): ${names}`);
};

const applyProjectMarkets = (state, order, markets, who) => {
  const original = new Set(originalCodes(order));
  const inProject = new Map(markets.map((m) => [m.code, Number(m.n) || null]));
  const list = additionalMarketsOf(order);
  const removed = list.filter((m) => m.source === MARKET_SOURCE.PROJECT && !inProject.has(m.code)).map((m) => m.code);
  const added = [...inProject.keys()].filter((code) => !original.has(code) && !list.some((m) => m.code === code));
  const now = new Date().toISOString();
  order.additionalMarkets = list.filter((m) => !removed.includes(m.code));
  order.additionalMarkets.forEach((m) => {
    m.inProject = inProject.has(m.code);
    // A country that came from the project follows the project's quota.
    if (m.inProject && m.source === MARKET_SOURCE.PROJECT) m.n = inProject.get(m.code);
  });
  added.forEach((code) =>
    order.additionalMarkets.push({
      id: uuid(),
      code,
      audience: '',
      n: inProject.get(code),
      cpi: null,
      source: MARKET_SOURCE.PROJECT,
      inProject: true,
      addedAt: now,
      addedBy: who,
    }),
  );
  if (added.length || removed.length) startTracking(order);
  if (added.length) logMarkets(state, order, who, 'added', added, MARKET_SOURCE.PROJECT);
  if (removed.length) logMarkets(state, order, who, 'removed', removed, MARKET_SOURCE.PROJECT);
  return { projectId: order.projectId, added, removed };
};

export const biddingApi = {
  // stageCounts (and newCounts, the new bids among them) are computed before the stage filter so every
  // quick-filter pill can show its size. `who` is the user the unread replies are counted for.
  list: ({ filters = {}, stage = '', page = 1, pageSize = 10 } = {}, who) =>
    request((state) => {
      const all = sortedFiltered(state, filters);
      const stageCounts = Object.fromEntries(BID_STAGES.map((s) => [s.value, all.filter((b) => inStage(b, s.value)).length]));
      const newCounts = Object.fromEntries(BID_STAGES.map((s) => [s.value, all.filter((b) => inStage(b, s.value) && isNewBid(b)).length]));
      const rows = stage ? all.filter((b) => inStage(b, stage)) : all;
      const start = (page - 1) * pageSize;
      return { items: rows.slice(start, start + pageSize).map((b) => summarize(state, b, who)), total: rows.length, stageCounts, newCounts };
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
      requireSales(who);
      requireText(payload.client, 'Client is required.', 'client');
      if (!isEmail(payload.contactEmail)) throw new ApiError('Enter a valid sender email.', { field: 'contactEmail' });
      const ccError = emailListError(payload.cc);
      if (ccError) throw new ApiError(ccError, { field: 'cc' });
      requireText(payload.subject, 'Subject is required.', 'subject');
      requireText(payload.body, 'Paste the client brief.', 'body');
      const segments = normalizeSegments(payload.segments);
      if (!segments.length) throw new ApiError('Choose at least one segment.', { field: 'segments' });
      if (payload.assignedTo && !BID_OWNERS.includes(payload.assignedTo)) throw new ApiError('Unknown assignee.', { field: 'assignedTo' });
      const at = new Date().toISOString();
      const name = String(payload.contactName || '').trim() || payload.contactEmail.trim();
      const bid = newBid(state, {
        client: payload.client.trim(),
        contactName: name,
        contactEmail: payload.contactEmail.trim(),
        subject: payload.subject.trim(),
        segments,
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

  // Simulates pulling new emails from the sales inbox: new bids, and client replies to existing ones.
  // Resolves with { bids, replies } that were added.
  syncInbox: (who) =>
    mutate(
      (state) => {
        requireSales(who);
        const replies = deliverReplies(state);
        if (replies.length) setTimeout(repliesChanged);
        const batch = state.inbox.splice(0, SYNC_BATCH);
        const now = Date.now();
        const bids = batch.map((email, i) => {
          const at = new Date(now - (batch.length - i) * 60000).toISOString();
          const message = { ...inboundMessage({ ...email, at }), id: uuid() };
          const bid = newBid(state, {
            client: email.client,
            contactName: message.from.name,
            contactEmail: message.from.email,
            subject: email.subject,
            segments: email.segments,
            assignedTo: '',
            receivedAt: at,
            thread: [message],
          });
          log(bid, who, 'received', `Bid email synced from ${BIDS_INBOX}`);
          state.bids.push(bid);
          return summarize(state, bid, who);
        });
        return { bids, replies };
      },
      { min: 700, max: 1200 },
    ),

  // Looks for client replies (called every REPLY_CHECK_SECONDS while the app is open). Resolves with the new ones.
  checkInbox: () =>
    request(
      (state) => {
        const replies = deliverReplies(state);
        if (replies.length) {
          persist();
          repliesChanged();
        }
        return clone(replies);
      },
      { min: 50, max: 150 },
    ),

  // Client replies `who` has not opened yet, newest first.
  unreadReplies: (who) =>
    request(
      (state) =>
        clone(
          state.bids
            .flatMap((b) => b.thread.filter((m) => isUnreadReply(m, who)).map((m) => replyItem(state, b, m)))
            .sort((a, b) => (a.at < b.at ? 1 : -1)),
        ),
      { min: 50, max: 150 },
    ),

  markThreadRead: (id, who) =>
    mutate(
      (state) => {
        const bid = findBid(state, id);
        if (markRead(bid, who)) setTimeout(repliesChanged);
        return view(state, bid);
      },
      { min: 50, max: 150 },
    ),

  assign: (id, owner, who) =>
    mutate((state) => {
      const user = requireSales(who);
      const bid = findBid(state, id);
      const next = owner || '';
      if (next && !BID_OWNERS.includes(next)) throw new ApiError('Unknown assignee.');
      if (bid.assignedTo !== next) {
        if (!canAssignBid(user, bid)) throw new ApiError(ASSIGNMENT_LOCKED, { status: 403 });
        bid.assignedTo = next;
        if (next && !bid.firstAssignedAt) bid.firstAssignedAt = new Date().toISOString();
        log(bid, who, 'assign', next ? `Assigned to ${next}` : 'Unassigned');
      }
      return view(state, bid);
    }),

  // Segments from the Bid details card: they apply to every target group, and suggested CPIs follow them.
  setSegments: (id, list, who) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      requireOpen(bid);
      const segments = normalizeSegments(list);
      if (!segments.length) throw new ApiError('Choose at least one segment.', { field: 'segments' });
      if (bid.segments.join() !== segments.join()) {
        log(bid, who, 'specs', `Segment changed from ${segmentLabel(bid.segments)} to ${segmentLabel(segments)}`);
      }
      // One target group per segment: new segments get their own group, groups of removed segments go.
      const columns = groupsForSegments(bid.specs.columns, segments, bid.specs.rows || []);
      if (columns.length > MAX_TARGET_GROUPS) throw new ApiError(`Up to ${MAX_TARGET_GROUPS} target groups. Remove one on the Specs tab first.`, { status: 409 });
      const ids = new Set(bid.specs.columns.map((c) => c.id));
      const added = columns.filter((c) => !ids.has(c.id)).map((c) => c.label);
      const removed = bid.specs.columns.filter((c) => !columns.some((n) => n.id === c.id)).map((c) => c.label || 'Unnamed target group');
      if (added.length) log(bid, who, 'specs', `Target group added: ${added.join(', ')}`);
      if (removed.length) log(bid, who, 'specs', `Target group removed: ${removed.join(', ')}`);
      bid.segments = segments;
      bid.specs.columns = columns.map((c) => normalizeColumn(c, (bid.specs.rows || []).map(normalizeRow)));
      return view(state, bid);
    }),

  // Bid Lost / Rejected / Passed stops the bid's workflow; with notifyClient the client is emailed on the bid's thread
  // that we cannot go ahead (reply.closingEmail). Any other status reopens a closed bid.
  setStatus: (id, status, reason, who, { notifyClient = false } = {}) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      if (!BID_STATUSES.includes(status)) throw new ApiError('Unknown status.');
      const why = String(reason || '').trim();
      if (needsReason(status) && !why) throw new ApiError('Please give a reason.', { field: 'reason' });
      if (status === BID_STATUS.ORDERED && !ordersOf(state, id).length) {
        throw new ApiError('Raise an order on the Project tab to mark this bid Ordered.', { status: 409 });
      }
      const closing = status === BID_STATUS.CLOSED && !isClosedBid(bid);
      setBidStatus(bid, status, why, who);
      // No order can be raised any more, so an approval request still waiting for a decision is withdrawn.
      if (closing && bid.orderApproval?.status === 'pending') {
        log(bid, who, 'order', `Approval request for ${usdInCurrency(specsFromBid(bid), bid.orderApproval.amount)} withdrawn: the bid was closed`);
        bid.orderApproval = null;
      }
      if (closing && notifyClient) {
        const email = closingEmail(view(state, bid), who);
        pushClientNotice(bid, who, email, { closing: true });
        log(bid, who, 'email', `Closing email sent to ${email.to.join(', ')}: unable to proceed with this request`);
      }
      return view(state, bid);
    }),

  // The rate card is assigned by the system: whatever rateCardId the client sends is ignored.
  saveSpecs: (id, specs, who) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      requireOpen(bid);
      const rows = (Array.isArray(specs.rows) ? specs.rows : []).map(normalizeRow);
      const next = {
        rateCardId: bid.specs?.rateCardId || DEFAULT_RATE_CARD,
        include: { ...DEFAULT_INCLUDE, ...(specs.include || {}) },
        rows,
        columns: (Array.isArray(specs.columns) ? specs.columns : []).map((c) => settleOverallN(normalizeColumn(c, rows))),
        fieldworkDays: String(specs.fieldworkDays ?? '').trim(),
        devices: normalizeDevices(specs.devices),
        ...currencyFields(specs),
        services: (Array.isArray(specs.services) ? specs.services : []).map(normalizeService).filter((sv) => !isBlankService(sv)),
      };
      const shapeError = specsShapeError(next);
      if (shapeError) throw new ApiError(shapeError);
      if (Object.keys(validateSpecs(next)).length) throw new ApiError('Some specs need attention.', { field: 'specs' });
      const segments = specsSegments(next);
      if (bid.segments.join() !== segments.join()) {
        log(bid, who, 'specs', `Segment changed from ${segmentLabel(bid.segments)} to ${segmentLabel(segments)}`);
      }
      const before = currencyFields(bid.specs || {});
      if (currencyCode(before) !== currencyCode(next) || exchangeRate(before) !== exchangeRate(next)) {
        log(bid, who, 'specs', isForeign(next) ? `Currency set to ${currencyCode(next)} at ${rateLabel(next)}` : `Currency set to ${BASE_CURRENCY}`);
      }
      bid.segments = segments;
      bid.specs = next;
      const groups = next.columns.length;
      const markets = next.columns.reduce((sum, c) => sum + c.markets.length, 0);
      log(
        bid,
        who,
        'specs',
        `Specs saved: ${groups} target group${groups === 1 ? '' : 's'}, ${markets} market${markets === 1 ? '' : 's'}, total ${formatBidTotal(specsFromBid(bid))}`,
      );
      return view(state, bid);
    }),

  // Sends a reply / forward from the sales inbox. With markSubmitted the bid moves to Bid Submitted.
  // `message.html` is the editor's HTML body: the stored email keeps the full HTML document (`html`) and its
  // plain-text fallback (`body`), which a mail backend sends together as multipart/alternative.
  // The subject is always rebuilt as "Re: <subject> || (DXQ-…)" ("Fwd:" for a forward), with the DXD- IDs once
  // orders are raised, so the client's answers come back to this bid; `inReplyTo` keeps the email on the client's
  // thread. DEFAULT_SALES_CC is always copied (once, and not when it is already in To).
  sendEmail: (id, message, { markSubmitted = false } = {}, who) =>
    mutate(
      (state) => {
        requireSales(who);
        const bid = findBid(state, id);
        const toError = emailListError(message.to, { required: true });
        if (toError) throw new ApiError(toError, { field: 'to' });
        const ccError = emailListError(message.cc);
        if (ccError) throw new ApiError(ccError, { field: 'cc' });
        const subject = buildQuoteSubject(message.subject, view(state, bid), { forward: message.mode === 'forward' });
        if (!subject) throw new ApiError('Subject is required.', { field: 'subject' });
        const content = buildEmailContent(String(message.html ?? ''), subject);
        if (!content.text) throw new ApiError('Write a message before sending.', { field: 'body' });
        if (markSubmitted && bid.status === BID_STATUS.ORDERED) {
          throw new ApiError('This bid is already Ordered.', { status: 409 });
        }
        if (markSubmitted) requireOpen(bid);
        const to = parseEmailList(message.to);
        const inReplyTo = bid.thread.filter((m) => m.direction === 'in').pop()?.id || null;
        if (markRead(bid, who)) setTimeout(repliesChanged);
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
          inReplyTo,
        });
        log(bid, who, 'email', `${message.mode === 'forward' ? 'Email forwarded' : 'Reply sent'} to ${to.join(', ')}`);
        if (markSubmitted) {
          setBidStatus(bid, BID_STATUS.SUBMITTED, '', who);
          queueDemoReply(state, bid, subject);
        }
        return view(state, bid);
      },
      { min: 600, max: 1000 },
    ),

  // Acknowledge: tells the client the bid is being reviewed and when they will hear back ({ amount, unit }, e.g.
  // 2 hours). The email answers the client's latest email on the bid's thread; it and the committed response
  // time are kept in bid.acknowledgements. A bid can be acknowledged again (to give a new time) until its quote is sent.
  acknowledge: (id, { amount, unit } = {}, who) =>
    mutate(
      (state) => {
        requireSales(who);
        const bid = findBid(state, id);
        if (!canAcknowledge(bid)) {
          throw new ApiError(
            bid.submittedAt ? 'The quote has already been sent for this bid, so it no longer needs an acknowledgement.' : `Only bids in ${BID_STATUS.IN_PROGRESS} can be acknowledged.`,
            { status: 409 },
          );
        }
        const duration = ackDuration(amount, unit);
        if (duration.error) throw new ApiError(duration.error, { field: 'duration' });
        const email = acknowledgementEmail(view(state, bid), who, duration);
        const at = new Date();
        const dueAt = new Date(at.getTime() + duration.minutes * 60000).toISOString();
        const messageId = pushClientNotice(bid, who, email, { at: at.toISOString(), ack: { label: duration.label, dueAt } }).id;
        bid.acknowledgements = [
          ...acknowledgementsOf(bid),
          {
            id: uuid(),
            at: at.toISOString(),
            who,
            amount: duration.amount,
            unit: duration.unit,
            minutes: duration.minutes,
            label: duration.label,
            dueAt,
            to: email.to,
            cc: email.cc,
            subject: email.subject,
            body: email.text,
            html: email.html,
            messageId,
          },
        ];
        log(bid, who, 'acknowledged', `Acknowledgement sent to ${email.to.join(', ')}: update within the next ${duration.label} (by ${formatDateTime(dueAt)})`);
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
  // stats.lastDay (orders raised in the last 24 hours) always covers the whole marketplace, whatever the filters.
  listOrderPage: ({ filters = {}, stage = '', page = 1, pageSize = 10 } = {}) =>
    request((state) => {
      const all = filteredOrders(state, filters);
      const stageCounts = Object.fromEntries(ORDER_STAGES.map((s) => [s.value, all.filter((o) => inOrderStage(o, s.value)).length]));
      const rows = all.filter((o) => inOrderStage(o, stage));
      const start = (page - 1) * pageSize;
      const stats = { ...orderStats(all), lastDay: lastDayOrders(state.orders) };
      return { items: rows.slice(start, start + pageSize), total: rows.length, stageCounts, stats };
    }),

  exportOrders: ({ filters, stage = '' } = {}) => request((state) => filteredOrders(state, filters).filter((o) => inOrderStage(o, stage))),

  getOrder: (orderId) => request((state) => orderRow(state, findOrder(state, orderId)), { min: 200, max: 450 }),

  setOrderNotes: (orderId, notes, who) =>
    mutate((state) => {
      if (!canEditPmNotes(userByName(who))) throw new ApiError(PM_NOTES_LOCKED, { status: 403 });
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
  // value (in USD) at the final N and CPIs entered so far; an approval covers orders of that value or more.
  // Only a Manager / TL can record the approver's decision.
  requestOrderApproval: (id, { amount, approver, reason }, who) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      requireOpen(bid);
      requireAssigned(bid);
      const value = roundCents(Number(amount));
      if (!Number.isFinite(value) || value < 0) throw new ApiError('Enter the order value to approve.', { field: 'amount' });
      // Amounts are in USD, shown with what they are in the bid's currency.
      const money = (usd) => usdInCurrency(specsFromBid(bid), usd);
      if (value >= MIN_ORDER_VALUE_USD) throw new ApiError(`Orders of ${money(MIN_ORDER_VALUE_USD)} or more do not need approval.`);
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
      log(bid, who, 'order', `Approval requested from ${approver} to raise an order of ${money(value)} (below the ${money(MIN_ORDER_VALUE_USD)} minimum)`);
      return view(state, bid);
    }),

  decideOrderApproval: (id, { approve, note = '' }, who) =>
    mutate((state) => {
      if (!canApproveOrders(userByName(who))) throw new ApiError('Only a Manager / TL can approve or reject the request.', { status: 403 });
      const bid = findBid(state, id);
      requireOpen(bid);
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
        `${approval.approver} ${approve ? 'approved' : 'rejected'} raising an order of ${usdInCurrency(specsFromBid(bid), approval.amount)}${approval.decisionNote ? ` (${approval.decisionNote})` : ''}`,
      );
      return view(state, bid);
    }),

  withdrawOrderApproval: (id, who) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      if (bid.orderApproval) {
        log(bid, who, 'order', `Approval request for ${usdInCurrency(specsFromBid(bid), bid.orderApproval.amount)} withdrawn`);
        bid.orderApproval = null;
      }
      return view(state, bid);
    }),

  // Hands the bid over to the PM team: generates the order's DXD project ID automatically and marks the bid Ordered.
  // Only an assigned bid can be ordered. The order takes the methodology, final N and CPI of each market and the
  // documents from `form` (see raiseOrder.js), and the currency and exchange rate from the saved specs. Below the minimum order value it needs an approved request
  // first, which the order then keeps. Orders start unassigned; the PM team picks them up from the queue.
  raiseOrder: (id, form = {}, who) =>
    mutate(
      (state) => {
        requireSales(who);
        const bid = findBid(state, id);
        requireOpen(bid);
        requireAssigned(bid);
        const specs = specsFromBid(bid);
        if (!specs.columns.length || Object.keys(validateSpecs(specs, { complete: true })).length) {
          throw new ApiError('Complete LOI, IR, markets, and N and CPI for each market on the Specs tab first.', { status: 422 });
        }
        // The order is in the currency chosen on the Specs tab, at its exchange rate.
        const input = orderForm(specs, { ...blankOrderForm(), ...form });
        const errors = validateOrderForm(specs, input);
        ['orderType', 'methodology', 'currency', 'currencyOther', 'fxRate'].forEach((field) => {
          if (errors[field]) throw new ApiError(errors[field], { field });
        });
        if (Object.keys(errors).length) throw new ApiError('Enter a valid N and final CPI for every market.', { field: 'lines' });

        const pricing = orderPricing(specs, input);
        const approval = bid.orderApproval || null;
        const check = approvalState(approval, pricing.valueUsd);
        const money = (usd) => usdInCurrency(input, usd);
        const min = money(MIN_ORDER_VALUE_USD);
        const blocked = {
          none: `Orders below ${min} need approval. Request approval for ${money(pricing.valueUsd)} first.`,
          pending: `The approval request is still waiting for ${approval?.approver}.`,
          rejected: `${approval?.approver} rejected the approval request. Request approval again or change the final N or CPIs.`,
          outdated: `The approval covers orders of ${money(approval?.amount)} or more; this order is ${money(pricing.valueUsd)}. Request approval again.`,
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
          orderType: input.orderType,
          methodology: input.orderType === ORDER_TYPE_OTHERS ? String(input.methodology).trim() : '',
          approval: check === 'approved' ? clone(approval) : null,
          pmName: '',
          notes: String(input.notes || '').trim(),
          documents: cleanDocuments(input.documents),
          additionalMarkets: [],
          emails: [],
          receivedAt: now,
          assignedAt: null,
          firstAssignedAt: null,
          assignDurationMs: null,
          raisedBy: who,
          project: null,
          history: [{ id: uuid(), type: 'created', at: now, who }],
          ...orderSnapshot(bid, input),
        };
        state.orders.push(order);
        // A request belongs to the order it was made for: the next order starts without one.
        bid.orderApproval = null;
        log(
          bid,
          who,
          'order',
          `Order ${order.projectId} raised (${orderTypeLabel(order)}, ${formatMoney(order.total, order.currency)}) and sent to the PM queue`,
        );
        setBidStatus(bid, BID_STATUS.ORDERED, '', who);
        return { bid: view(state, bid), order: orderRow(state, order) };
      },
      { min: 600, max: 1000 },
    ),

  // Adds or changes (data.id) a country added to the study after the order was raised. It is recorded on the order
  // next to its original scope, which never changes. `cpi` is optional, in the order currency.
  saveAdditionalMarket: (orderId, data, who) =>
    mutate((state) => {
      requireSales(who);
      const order = findOrder(state, orderId);
      const list = additionalMarketsOf(order);
      const { id, code, audience = '' } = data;
      if (!COUNTRIES.some((c) => c.code === code)) throw new ApiError('Choose a country.', { field: 'code' });
      if (originalCodes(order).includes(code)) {
        throw new ApiError(`${countryName(code)} is already in the original specs of ${order.projectId}.`, { status: 409, field: 'code' });
      }
      if (list.some((m) => m.code === code && m.id !== id)) {
        throw new ApiError(`${countryName(code)} was already added to ${order.projectId}.`, { status: 409, field: 'code' });
      }
      const n = Number(data.n);
      if (!Number.isInteger(n) || n < 1 || n > 100000) throw new ApiError('Whole number, 1–100,000', { field: 'n' });
      const rawCpi = String(data.cpi ?? '').trim();
      const cpi = rawCpi ? Number(rawCpi) : null;
      if (cpi !== null && !(cpi > 0)) throw new ApiError('Must be more than 0', { field: 'cpi' });

      const existing = id && list.find((m) => m.id === id);
      if (id && !existing) throw new ApiError('This country was removed. Reload the order.', { status: 404 });
      startTracking(order);
      if (existing) Object.assign(existing, { code, audience, n, cpi });
      else {
        list.push({ id: uuid(), code, audience, n, cpi, source: MARKET_SOURCE.BIDDING, inProject: false, addedAt: new Date().toISOString(), addedBy: who });
      }
      logMarkets(state, order, who, existing ? 'updated' : 'added', [code]);
      return orderRow(state, order);
    }),

  removeAdditionalMarket: (orderId, marketId, who) =>
    mutate((state) => {
      requireSales(who);
      const order = findOrder(state, orderId);
      const market = additionalMarketsOf(order).find((m) => m.id === marketId);
      if (!market) throw new ApiError('This country was already removed.', { status: 404 });
      if (market.inProject) {
        throw new ApiError(`${countryName(market.code)} is a market of project ${order.project.projectId}. Remove it from the project first.`, { status: 409 });
      }
      startTracking(order);
      order.additionalMarkets = order.additionalMarkets.filter((m) => m.id !== marketId);
      logMarkets(state, order, who, 'removed', [market.code]);
      return orderRow(state, order);
    }),

  // Called when a survey project is saved: markets the PM added to (or removed from) it are mapped to its order.
  // `markets` = [{ code, n }]. Resolves with { projectId, added, removed } (country codes), or null when the
  // project was not created from an order.
  syncProjectMarkets: (surveyId, markets, who) =>
    mutate(
      (state) => {
        const order = state.orders.find((o) => o.project?.surveyId === surveyId);
        return order ? applyProjectMarkets(state, order, markets, who) : null;
      },
      { min: 50, max: 150 },
    ),

  // Records the survey project the PM created from the order (Surveys > Create Survey, prefilled from the order).
  // One project per order. `markets` = [{ code, n }] of the project.
  linkOrderProject: (orderId, { surveyId, projectId, projectName, markets = [] } = {}, who) =>
    mutate((state) => {
      const order = findOrder(state, orderId);
      requireText(surveyId, 'The survey is missing.');
      if (order.project) throw new ApiError(`Project ${order.project.projectId} was already created from this order.`, { status: 409 });
      if (isClosedBid(state.bids.find((b) => b.id === order.bidId))) {
        throw new ApiError(`Bid ${order.bidCode} is ${BID_STATUS.CLOSED}, so no project can be created from order ${order.projectId}.`, { status: 409 });
      }
      startTracking(order);
      const now = new Date().toISOString();
      order.project = { surveyId, projectId, projectName, createdAt: now, createdBy: who };
      order.history.push({ id: uuid(), type: 'project', at: now, who, projectId, projectName });
      const bid = state.bids.find((b) => b.id === order.bidId);
      if (bid) log(bid, who, 'order', `Project ${projectId} (${projectName}) created from order ${order.projectId}`);
      applyProjectMarkets(state, order, markets, who);
      return orderRow(state, order);
    }),

  // Assigns (or unassigns, with an empty pmName) an order. Every change is added to the order's history;
  // the first assignment also records how long after the order was generated it happened (time to assign).
  // The PM gets an email with the order's details. The mock only records it on the order (order.emails); a backend
  // sends it from here.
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
        if (pmName) {
          const email = assignmentEmail(order, { name: pmName, email: pmEmail(pmName) }, who);
          order.emails = [...(order.emails || []), { id: uuid(), at: now, pmName, ...email }];
          order.history.push({ id: uuid(), type: 'email', at: now, who, pmName, to: email.to });
        }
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
