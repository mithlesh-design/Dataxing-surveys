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
  ORDER_TYPES,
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
  quoteText,
  scopeRows,
  specsFromBid,
  specsShapeError,
  specsTotal,
  validateSpecs,
} from '../specs';
import { emailListError, formatUsd, isEmail, parseEmailList, randomBidCode, statusText } from '../format';
import { buildBiddingSeed, inboundMessage, inboxSeed } from './seed';

const DB_KEY = 'dx-bidding-db';
// Version 3: DXQ- Bid IDs, N / CPI per market, custom rows. Older demo data is replaced by a fresh seed.
const DB_VERSION = 3;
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

const orderSnapshot = (bid) => {
  const specs = specsFromBid(bid);
  return { scope: scopeRows(specs), total: specsTotal(specs) };
};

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
  seeded.orders.forEach((o) => Object.assign(o, orderSnapshot(seeded.bids.find((b) => b.id === o.bidId))));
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

  // Logs a bid by hand, as if the email had just arrived at the sales inbox.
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
            cc: parseEmailList(payload.cc),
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
      };
      const shapeError = specsShapeError(next);
      if (shapeError) throw new ApiError(shapeError);
      if (Object.keys(validateSpecs(next)).length) throw new ApiError('Some specs need attention.', { field: 'specs' });
      if (bid.segment !== next.segment) log(bid, who, 'specs', `Segment changed from ${bid.segment} to ${next.segment}`);
      bid.segment = next.segment;
      bid.specs = { rateCardId: next.rateCardId, include: next.include, rows: next.rows, columns: next.columns };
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
  sendEmail: (id, message, { markSubmitted = false } = {}, who) =>
    mutate(
      (state) => {
        const bid = findBid(state, id);
        const toError = emailListError(message.to, { required: true });
        if (toError) throw new ApiError(toError, { field: 'to' });
        const ccError = emailListError(message.cc);
        if (ccError) throw new ApiError(ccError, { field: 'cc' });
        requireText(message.subject, 'Subject is required.', 'subject');
        requireText(message.body, 'Write a message before sending.', 'body');
        if (markSubmitted && bid.status === BID_STATUS.ORDERED) {
          throw new ApiError('This bid is already Ordered.', { status: 409 });
        }
        const to = parseEmailList(message.to);
        bid.thread.push({
          id: uuid(),
          direction: 'out',
          from: { name: BIDS_INBOX_NAME, email: BIDS_INBOX },
          to,
          cc: parseEmailList(message.cc),
          at: new Date().toISOString(),
          subject: message.subject.trim(),
          body: message.body.trim(),
          attachments: [],
          sentBy: who,
        });
        log(bid, who, 'email', `${message.mode === 'forward' ? 'Email forwarded' : 'Reply sent'} to ${to.join(', ')}`);
        if (markSubmitted) setBidStatus(bid, BID_STATUS.SUBMITTED, '', who);
        return view(state, bid);
      },
      { min: 600, max: 1000 },
    ),

  listOrders: () =>
    request((state) => clone(state.orders.slice().sort((a, b) => (a.receivedAt < b.receivedAt ? -1 : 1))), { min: 250, max: 500 }),

  // Hands the bid over to the PM team: creates a DXD project ID and marks the bid Ordered.
  // Orders start unassigned; the PM team picks them up from the queue.
  raiseOrder: (id, { orderType, notes = '' }, who) =>
    mutate(
      (state) => {
        const bid = findBid(state, id);
        if (!ORDER_TYPES.some((t) => t.code === orderType)) throw new ApiError('Choose an order type.', { field: 'orderType' });
        const specs = specsFromBid(bid);
        if (!specs.columns.length || Object.keys(validateSpecs(specs, { complete: true })).length) {
          throw new ApiError('Complete LOI, IR, markets, and N and CPI for each market on the Specs tab first.', { status: 422 });
        }
        const now = new Date().toISOString();
        const number = nextProjectNumber(state.orders);
        const order = {
          id: uuid(),
          projectNumber: String(number),
          projectId: `${PROJECT_ID_PREFIX}${number}`,
          bidId: bid.id,
          bidCode: bid.code,
          client: bid.client,
          orderType,
          pmName: '',
          notes: String(notes || '').trim(),
          receivedAt: now,
          assignedAt: null,
          raisedBy: who,
          ...orderSnapshot(bid),
        };
        state.orders.push(order);
        log(bid, who, 'order', `Order ${order.projectId} raised (type ${orderType}) and sent to the PM queue`);
        setBidStatus(bid, BID_STATUS.ORDERED, '', who);
        return { bid: view(state, bid), order };
      },
      { min: 600, max: 1000 },
    ),

  assignOrder: (orderId, pmName, who) =>
    mutate((state) => {
      const order = state.orders.find((o) => o.id === orderId);
      if (!order) throw new ApiError('Order not found.', { status: 404 });
      if (pmName && !PM_NAMES.includes(pmName)) throw new ApiError('Unknown PM.');
      if (order.pmName !== pmName) {
        order.pmName = pmName;
        order.assignedAt = pmName ? new Date().toISOString() : null;
        const bid = state.bids.find((b) => b.id === order.bidId);
        if (bid) log(bid, who, 'order', pmName ? `Order ${order.projectId} assigned to ${pmName}` : `Order ${order.projectId} unassigned`);
      }
      return order;
    }),
};
