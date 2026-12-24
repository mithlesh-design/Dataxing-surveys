// Mock REST layer for the Bidding module (bid emails, specs, replies and PM orders).
// Persists to its own localStorage key and simulates latency like surveyApi, so every screen goes through
// real loading / success / error paths. To connect a backend (e.g. the xing@dataxing.com email sync),
// keep these function signatures and replace each request(...) body with a fetch call.
import { ApiError, readDb as readSurveyDb } from '../../api/surveyApi';
import { COUNTRIES, PM_NAMES, PROJECT_ID_PREFIX, countryName } from '../../data/constants';
import {
  ASSIGNMENT_LOCKED,
  PM_NOTES_LOCKED,
  ROLES,
  SALES_READ_ONLY,
  canApproveOrders,
  canAssignBid,
  canEditBids,
  canEditPmNotes,
  isManager,
  pmEmail,
  userByName,
} from '../../data/users';
import { formatDateTime, toYmd } from '../../utils/format';
import { uuid } from '../../utils/ids';
import {
  ASSIGN_FIRST,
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
  PM_INBOX,
  STUDY_TYPE_FIRST,
  STUDY_TYPES,
  UNASSIGNED,
  isClosedBid,
  needsReason,
  normalizeDevices,
  normalizeSegments,
  normalizeSpecial,
  segmentLabel,
  specialLabel,
  studyTypeLabel,
} from '../constants';
import { DEFAULT_RATE_CARD } from '../rateCards';
import {
  DEFAULT_INCLUDE,
  emptySpecs,
  extraSpecFields,
  isComplete,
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
import { emailListError, formatMoney, isEmail, isNewBid, outgoingCc, parseEmailList, randomBidCode, signedMoney, statusText, withSalesCc } from '../format';
import { QUOTE_ATTR, buildEmailContent, buildQuoteSubject } from '../quoteEmail';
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
import { closingEmail, followUpEmail, isUnreadReply, replySnippet } from '../reply';
import { ackDuration, ackTemplateKey, acknowledgementEmail, acknowledgementsOf, canAcknowledge, latestAck } from '../acknowledgement';
import { followUpTemplateFor, passReasonErrors, registerTemplateSource, standardTemplate, templateErrors } from '../templates';
import { duplicateCandidates, looksLikeRevision, threadMatch } from '../threading';
import { changeSummary, closureCheck, currentLines, originalValue, pendingRevision, rebuiltScope, sampleChanges, specFieldChanges, valueWithN } from '../orderChanges';
import { orderMail } from '../orderMail';
import { DEMO_REPLY, buildBiddingSeed, inboundMessage, inboxSeed } from './seed';

const DB_KEY = 'dx-bidding-db';
// Version 6: study types, special requirements, internal notes, notifications, follow-ups, post-order changes,
// N revisions and project closure, template settings and the bid history behind the CPI / IR references and
// reports. Older demo data is replaced by a fresh seed.
const DB_VERSION = 6;
// Same switch as surveyApi: localStorage "dx-fail-rate" between 0 and 1 simulates flaky network calls.
const FAIL_RATE_KEY = 'dx-fail-rate';
// Emails pulled from the inbox per "Sync Emails" click.
const SYNC_BATCH = 3;
// Demo only: how long after a quote is sent the client answers on the same thread.
const DEMO_REPLY_DELAY_MS = 30000;

let db = null;
// True while the demo data is being built: the email templates then use their standard wording.
let seeding = false;

registerTemplateSource(() => {
  if (!db && !seeding) loadDb();
  return db?.settings || null;
});

// ---------- change listeners ----------

// Data changed in another tab (another user in the demo): open pages reload what they show.
const dataListeners = new Set();
export const subscribeToData = (fn) => {
  dataListeners.add(fn);
  return () => dataListeners.delete(fn);
};
// Notifications added or read (in this tab or another one).
const notificationListeners = new Set();
export const subscribeToNotifications = (fn) => {
  notificationListeners.add(fn);
  return () => notificationListeners.delete(fn);
};
const notificationsChanged = () => notificationListeners.forEach((fn) => fn());

// Another tab saved the data: take its copy, so this tab never writes back an outdated one.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== DB_KEY || !e.newValue) return;
    try {
      const next = JSON.parse(e.newValue);
      if (next.version !== DB_VERSION) return;
      db = next;
      dataListeners.forEach((fn) => fn());
      notificationsChanged();
      setTimeout(() => replyListeners.forEach((fn) => fn()));
    } catch {
      // ignore a partial write; the next one brings the data
    }
  });
}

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
    special: normalizeSpecial(specs.special),
    specialOther: specs.specialOther || '',
    currency: pricing.currency,
    fxRate: pricing.rate,
    total: pricing.value,
    totalUsd: pricing.valueUsd,
    bidTotal: pricing.bidValue,
    // The specs as ordered (order currency, final N and CPIs): N revisions are priced from them.
    pricedSpecs: ordered,
  };
};

// Bid email details an order carries to the Orders module.
const orderBidInfo = (bid) => ({
  subject: bid.subject,
  contactName: bid.contactName,
  contactEmail: bid.contactEmail,
  segments: bid.segments,
  bidOwner: bid.assignedTo || '',
  studyType: bid.studyType || '',
});

// Files the client sent on the bid's thread: they go to the PM with the order (point 2 of the client feedback).
// `stored` says whether this browser has the file itself (attached when the bid was logged by hand).
const clientAttachments = (bid) => {
  const seen = new Set();
  return bid.thread
    .filter((m) => m.direction === 'in')
    .flatMap((m) =>
      (m.attachments || []).map((a) => ({
        id: a.id || uuid(),
        name: a.name,
        size: a.size,
        mime: a.mime || '',
        type: guessDocumentType(a.name),
        source: 'client',
        stored: Boolean(a.stored),
        messageId: m.id,
        from: m.from.name || m.from.email,
        receivedAt: m.at,
      })),
    )
    .filter((d) => {
      const key = `${d.name}|${d.size}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

// What a document most likely is, from its name.
export const guessDocumentType = (name) => {
  if (/screen/i.test(name)) return 'Screener';
  if (/question|\bqre\b/i.test(name)) return 'Questionnaire';
  if (/brief|rfq|proposal/i.test(name)) return 'Project Brief';
  return 'Other';
};

// A random DXQ- Bid ID that no bid in `taken` (a Set of codes) uses yet. The new code is added to `taken`.
const uniqueBidCode = (taken) => {
  let code = randomBidCode();
  while (taken.has(code)) code = randomBidCode();
  taken.add(code);
  return code;
};

const freshDb = () => {
  seeding = true;
  try {
    return buildFreshDb();
  } finally {
    seeding = false;
  }
};

const buildFreshDb = () => {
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
  const notifications = [];
  // Notifications older than a week were seen already.
  const seedNotice = (o, n) =>
    notifications.push({
      id: `${o.id}-${n.type}`,
      readBy: Date.now() - new Date(n.at).getTime() > 7 * 24 * 3600000 ? n.to.filter((r) => !r.startsWith('role:')).concat('Admin User') : [],
      bidId: o.bidId,
      orderId: o.id,
      projectId: o.projectId,
      ref: `${o.bidCode} / ${o.projectId}`,
      tab: 'order',
      ...n,
    });
  seeded.orders.forEach((o) => {
    const post = o.seedPost || {};
    delete o.seedPost;
    const source = seeded.bids.find((b) => b.id === o.bidId);
    startTracking(o);
    // The client's files from the bid emails went to the PM with the order; the New Order mail went to the PM team.
    o.documents = [...(source ? clientAttachments(source) : []), ...(o.documents || [])];
    o.emails = [{ id: `${o.id}-mail`, type: 'orderMail', at: o.receivedAt, pmName: 'PM team', ...orderMail(o, o.raisedBy) }];
    o.history.push({ id: `${o.id}-mailh`, type: 'orderMail', at: o.receivedAt, who: o.raisedBy, to: PM_INBOX });
    o.originalTotal = o.total;
    o.rev = 0;
    o.changes = o.changes || [];
    o.revisions = o.revisions || [];
    if (post.closure) {
      const value = roundCents(o.total * post.closure.factor);
      o.closure = { at: post.closure.at, who: o.pmName, value, approvedValue: o.total, note: post.closure.note || '', achieved: {} };
      o.history.push({ id: `${o.id}-closed`, type: 'closed', at: post.closure.at, who: o.pmName });
    }
    if (post.change) {
      const bid = seeded.bids.find((b) => b.id === o.bidId);
      const before = { devices: o.devices, special: o.special, specialOther: o.specialOther };
      const items = specFieldChanges(o, { ...before, ...post.change.fields });
      Object.assign(o, post.change.fields);
      const salesRequest = post.change.salesRequest ? { ...post.change.salesRequest, by: o.pmName } : null;
      o.changes.push({ id: `${o.id}-ch1`, at: post.change.at, who: o.pmName, role: ROLES.PM, items, note: post.change.note, salesRequest });
      o.history.push({ id: `${o.id}-ch1h`, type: 'change', at: post.change.at, who: o.pmName, text: changeSummary(items) });
      bid?.log.push({ id: `${o.id}-ch1l`, at: post.change.at, who: o.pmName, type: 'order', text: `${o.projectId} (${o.bidCode}) changed by ${o.pmName}: ${changeSummary(items)}` });
      const owner = bid?.assignedTo || o.raisedBy;
      seedNotice(o, { type: 'orderChange', at: post.change.at, to: [owner], by: o.pmName, title: `${o.projectId} changed by ${o.pmName}`, text: changeSummary(items) });
      if (salesRequest) {
        o.history.push({ id: `${o.id}-ch1r`, type: 'salesRequest', at: post.change.at, who: o.pmName, text: salesRequest.message });
        seedNotice(o, { type: 'salesRequest', at: post.change.at, to: [owner], by: o.pmName, title: `${o.pmName} needs Sales input on ${o.projectId}`, text: salesRequest.message });
      }
    }
    if (post.revision) {
      const lines = currentLines(o);
      const line = lines[0];
      const to = Math.round(line.n * post.revision.factor);
      const { value } = valueWithN(o, { [line.key]: to });
      o.revisions.push({
        id: `${o.id}-rv1`,
        at: post.revision.at,
        who: o.pmName,
        reason: post.revision.reason,
        lines: [{ key: line.key, code: line.code, group: line.group, from: line.n, to, cpi: line.cpi }],
        fromValue: o.total,
        toValue: value,
        approver: ORDER_APPROVERS[0],
        status: 'pending',
        decidedAt: null,
        decidedBy: '',
        decisionNote: '',
      });
      const text = `N revision requested from ${ORDER_APPROVERS[0]}: ${formatMoney(o.total, o.currency)} → ${formatMoney(value, o.currency)} (${post.revision.reason})`;
      o.history.push({ id: `${o.id}-rv1h`, type: 'revision', at: post.revision.at, who: o.pmName, text });
      seedNotice(o, { type: 'revision', at: post.revision.at, to: [MANAGERS], by: o.pmName, title: `N revision on ${o.projectId} waiting for approval`, text });
    }
    if (o.closure) {
      const check = closureCheck(o);
      if (check?.mismatch) {
        const bid = seeded.bids.find((b) => b.id === o.bidId);
        seedNotice(o, {
          type: 'mismatch',
          at: o.closure.at,
          to: [bid?.assignedTo, MANAGERS].filter(Boolean),
          by: o.pmName,
          title: `Value mismatch on ${o.projectId}`,
          text: `Closed at ${formatMoney(check.value, o.currency)}, ${signedMoney(check.diff, o.currency)} against the approved ${formatMoney(check.approved, o.currency)}`,
          // Seen already: the history is old.
          readBy: ['Admin User', bid?.assignedTo].filter(Boolean),
        });
      }
    }
  });
  return {
    version: DB_VERSION,
    bids: seeded.bids,
    orders: seeded.orders,
    inbox: inboxSeed(),
    replies: seeded.replies,
    notifications,
    settings: { templates: {}, passReasons: null },
  };
};

const loadDb = () => {
  if (db) return db;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.version === DB_VERSION) {
        db = parsed;
        db.notifications = db.notifications || [];
        db.settings = db.settings || { templates: {}, passReasons: null };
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

// Any signed-in user (Sales, PM, Manager / TL): internal notes and the PM's post-order changes.
const requireUser = (who) => {
  const user = userByName(who);
  if (!user) throw new ApiError('Sign in to make changes.', { status: 401 });
  return user;
};

// Someone else saved the bid / order while the user was editing it: { by, at } say who and when.
export class ConflictError extends ApiError {
  constructor(message, details) {
    super(message, { status: 409 });
    this.code = 'conflict';
    this.details = details;
  }
}

// A bid must be assigned before any further action (specs, emails, status...).
const requireAssignedFirst = (bid) => {
  if (!bid.assignedTo) throw new ApiError(`${bid.code}: ${ASSIGN_FIRST}`, { status: 409, field: 'assignedTo' });
};

// ---------- notifications ----------

const MANAGERS = `role:${ROLES.MANAGER}`;

// Whether notification `n` is for `user`: by name, or by role ("role:Manager / TL").
// The author never gets their own notification, even when it goes to their whole role.
const isRecipient = (n, user) => Boolean(user) && n.by !== user.name && (n.to.includes(user.name) || n.to.includes(`role:${user.role}`));

/**
 * Adds a notification for `to` (user names and "role:<role>" entries; the author is left out). `tab` says where it
 * opens: a bid tab ('email', 'project') or 'order' for the order's details.
 */
const notify = (state, { type, to, bid, order, title, text, by, tab }) => {
  const recipients = [...new Set((to || []).filter(Boolean))].filter((r) => r !== by);
  if (!recipients.length) return;
  state.notifications.push({
    id: uuid(),
    at: new Date().toISOString(),
    type,
    to: recipients,
    by,
    bidId: bid?.id || order?.bidId || null,
    orderId: order?.id || null,
    projectId: order?.projectId || null,
    ref: [bid?.code || order?.bidCode, order?.projectId].filter(Boolean).join(' / '),
    title,
    text,
    tab: tab || (order ? 'order' : 'email'),
    readBy: [],
  });
  setTimeout(notificationsChanged);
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

// Full bid as the detail workspace sees it: stored fields plus its orders (as the Orders module shows them).
const view = (state, bid) => {
  const orders = ordersOf(state, bid.id).map((o) => orderRow(state, o));
  return {
    ...bid,
    studyType: bid.studyType || '',
    studyTypeOther: bid.studyTypeOther || '',
    studyTypeLabel: studyTypeLabel(bid.studyType, bid.studyTypeOther),
    revisedByClient: revisedByClient(bid),
    // The client wrote after the bid was marked Bid Lost / Rejected / Passed (it may need reopening).
    clientWroteAfterClosure: isClosedBid(bid) && Boolean(bid.closedAt) && bid.thread.some((m) => m.direction === 'in' && m.at > bid.closedAt),
    internalNotes: bid.internalNotes || [],
    followUps: bid.followUps || [],
    reopenings: bid.reopenings || [],
    specsRev: bid.specsRev || 0,
    duplicates: duplicatesOf(state, bid),
    orders,
    orderCount: orders.length,
  };
};

// Row shape for the Bids Q table and CSV export.
// What a bid is worth, for the bid list: in its currency, with the currency's code, and in USD.
const bidValues = (specs) => ({ currency: currencyCode(specs), total: bidTotal(specs), totalUsd: roundCents(specsTotal(specs)) });

// Bids flagged as possible duplicates of `b` that still exist and were not dismissed: [{ id, code }].
const duplicatesOf = (state, b) =>
  (b.possibleDuplicates || [])
    .filter((id) => !(b.dismissedDuplicates || []).includes(id))
    .map((id) => state.bids.find((x) => x.id === id))
    .filter(Boolean)
    .map((x) => ({ id: x.id, code: x.code, client: x.client, subject: x.subject, receivedAt: x.receivedAt, status: x.status }));

// A client email on the thread may have changed the requirements since the specs were last saved.
const revisedByClient = (b) => (b.thread || []).some((m) => m.revision && (!b.specsSavedAt || m.at > b.specsSavedAt));

// The latest email from the client, and whether it came after the last quote (feedback on it).
const lastClientAt = (b) => b.thread.filter((m) => m.direction === 'in').map((m) => m.at).sort().pop() || null;

const summarize = (state, b, who) => ({
  id: b.id,
  code: b.code,
  client: b.client,
  studyType: b.studyType || '',
  studyTypeLabel: studyTypeLabel(b.studyType, b.studyTypeOther),
  duplicates: duplicatesOf(state, b),
  lastClientAt: lastClientAt(b),
  lastQuotedAt: b.lastQuotedAt || b.submittedAt || null,
  followUps: (b.followUps || []).length,
  revisedByClient: revisedByClient(b),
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

// The bid whose thread an email answers (see threading.threadMatch): { bid, by } or null.
const matchThread = (state, email) => threadMatch(state.bids, email, (b) => ordersOf(state, b.id).map((o) => o.projectId));
const bidForSubject = (state, subject) => matchThread(state, { subject })?.bid || null;

/**
 * Adds a client email to the thread of the bid it answers instead of creating a bid: it is unread for everyone,
 * flagged when it looks like it revises the requirements, and logged. Returns the reply item for notifications.
 */
const attachToThread = (state, bid, message, by, who = 'Inbox sync') => {
  const msg = { ...message, id: uuid(), reply: true, readBy: [], matchedBy: by, revision: looksLikeRevision(message.body) };
  bid.thread.push(msg);
  bid.thread.sort((a, b) => (a.at < b.at ? -1 : 1));
  const how = { header: 'its reply headers', reference: 'the IDs in its subject', subject: 'its subject and sender' }[by] || 'its thread';
  log(bid, who, 'reply', `Client email from ${msg.from.name} added to the existing thread (matched by ${how}), not logged as a new bid`);
  if (msg.revision) log(bid, who, 'specs', 'The client email may change the requirements: review the specs');
  if (isClosedBid(bid)) log(bid, who, 'status', `The client wrote after the bid was marked ${BID_STATUS.CLOSED}: reopen it if the targeting or specs were revised`);
  return { ...replyItem(state, bid, msg), closed: isClosedBid(bid), revision: msg.revision };
};

// Adds the client replies that have arrived to their bid's thread. Resolves with one replyItem per reply.
const deliverReplies = (state, now = Date.now()) => {
  const due = state.replies.filter((r) => new Date(r.dueAt).getTime() <= now);
  if (!due.length) return [];
  state.replies = state.replies.filter((r) => !due.includes(r));
  return due.flatMap((r) => {
    const match = matchThread(state, r.message);
    if (!match) return [];
    const message = { ...r.message, id: uuid(), reply: true, readBy: [], revision: looksLikeRevision(r.message.body) };
    match.bid.thread.push(message);
    log(match.bid, 'Inbox sync', 'reply', `Client reply received from ${message.from.name}`);
    return [replyItem(state, match.bid, message)];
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
  unread.forEach((m) => {
    m.readBy = m.readBy || [];
  });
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
    special: o.special || [],
    specialOther: o.specialOther || '',
    specialLabel: specialLabel(o.special, o.specialOther),
    gm: Number.isFinite(o.gm) ? o.gm : null,
    studyType: o.studyType || bid?.studyType || '',
    bidAssignedTo: bid?.assignedTo || '',
    // Sales and PM notes about the bid and its orders (see addInternalNote).
    internalNotes: bid?.internalNotes || [],
    changes: o.changes || [],
    openRequests: (o.changes || []).filter((c) => c.salesRequest?.status === 'open').length,
    revisions: o.revisions || [],
    pendingRevision: pendingRevision(o),
    originalTotal: originalValue(o),
    lines: currentLines(o),
    closure: o.closure || null,
    closureCheck: closureCheck(o),
    rev: o.rev || 0,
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
    studyType: '',
    studyTypeOther: '',
    specsRev: 0,
    internalNotes: [],
    followUps: [],
    reopenings: [],
    possibleDuplicates: [],
    dismissedDuplicates: [],
    log: [],
  };
};

// Flags `bid` (just received or logged) as a possible duplicate of recent bids for the same opportunity.
const flagDuplicates = (state, bid) => {
  const found = duplicateCandidates(state.bids, { client: bid.client, contactEmail: bid.contactEmail, subject: bid.subject }, { excludeId: bid.id });
  bid.possibleDuplicates = found.map((c) => c.bid.id);
  if (found.length) log(bid, 'Duplicate check', 'received', `Possible duplicate of ${found.map((c) => c.bid.code).join(', ')}: same client opportunity`);
  return found;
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

// Document details stored on the order; the files themselves are in fileStore.js. `source` says where a document
// came from: 'sales' (attached when the order was raised), 'client' (the client's email) or 'pm' (added later).
const cleanDocuments = (documents, { source = 'sales', who = '', max = MAX_DOCUMENTS } = {}) => {
  const list = Array.isArray(documents) ? documents : [];
  if (list.length > max) throw new ApiError(`Up to ${MAX_DOCUMENTS} documents are allowed.`, { field: 'documents' });
  if (list.some((d) => !DOCUMENT_TYPES.includes(d.type))) throw new ApiError('Choose what each document is.', { field: 'documents' });
  const at = new Date().toISOString();
  return list.map(({ id, name, size, mime, type }) => ({ id, name, size, mime, type, source, stored: true, addedBy: who, addedAt: at }));
};

// Files attached to a client email logged by hand (stored in fileStore.js by the page before the call).
const cleanAttachments = (attachments) =>
  (Array.isArray(attachments) ? attachments : []).slice(0, MAX_DOCUMENTS).map(({ id, name, size, mime }) => ({ id, name, size: Number(size) || 0, mime: mime || '', stored: true }));

const roleOf = (who) => userByName(who)?.role || '';

// Bumps an order's revision (conflict checks) and records who changed it last.
const touchOrder = (order, who) => {
  order.rev = (order.rev || 0) + 1;
  order.updatedBy = who;
  order.updatedAt = new Date().toISOString();
};

// Refuses an edit made from an outdated copy of the order (someone else changed it meanwhile).
const requireOrderRev = (order, baseRev) => {
  if (Number.isInteger(baseRev) && baseRev !== (order.rev || 0)) {
    throw new ConflictError(`${order.updatedBy || 'Someone'} changed ${order.projectId} at ${formatDateTime(order.updatedAt)} while you were editing. Review the latest details and try again.`, {
      by: order.updatedBy || '',
      at: order.updatedAt || null,
    });
  }
};

// Records a post-order change on the order (its change history), the order's timeline and the bid's log, under the
// same DXQ / DXD reference, and tells the Sales owner when someone else made it.
const recordOrderChange = (state, order, who, items, { note = '', salesRequest = null } = {}) => {
  if (!items.length && !salesRequest) return null;
  if (!order.changes) order.changes = [];
  const at = new Date().toISOString();
  const change = { id: uuid(), at, who, role: roleOf(who), items, note: String(note || '').trim(), salesRequest };
  order.changes.push(change);
  const summary = changeSummary(items);
  if (items.length) order.history.push({ id: uuid(), type: 'change', at, who, text: summary });
  const bid = state.bids.find((b) => b.id === order.bidId);
  if (bid && items.length) log(bid, who, 'order', `${order.projectId} (${order.bidCode}) changed by ${who}: ${summary}${change.note ? ` (${change.note})` : ''}`);
  const owner = bid?.assignedTo || order.bidOwner;
  if (items.length) {
    notify(state, {
      type: 'orderChange',
      to: [owner, order.raisedBy],
      order,
      by: who,
      title: `${order.projectId} changed by ${who}`,
      text: summary,
    });
  }
  if (salesRequest) {
    order.history.push({ id: uuid(), type: 'salesRequest', at, who, text: salesRequest.message });
    if (bid) log(bid, who, 'order', `${who} asked Sales for input on ${order.projectId} (${order.bidCode}): ${salesRequest.message}`);
  }
  if (salesRequest) {
    notify(state, {
      type: 'salesRequest',
      to: [owner, order.raisedBy],
      order,
      by: who,
      title: `${who} needs Sales input on ${order.projectId}`,
      text: salesRequest.message,
    });
  }
  return change;
};

// ---------- additional countries ----------

const additionalMarketsOf = (order) => {
  if (!order.additionalMarkets) order.additionalMarkets = [];
  return order.additionalMarkets;
};

// Records a change of the order's additional countries on its timeline and on the bid's log, with both IDs.
// A change made by the PM is also added to the order's change history, and the Sales owner is told.
const logMarkets = (state, order, who, action, codes, source = MARKET_SOURCE.BIDDING) => {
  order.history.push({ id: uuid(), type: 'markets', at: new Date().toISOString(), who, action, codes, source });
  touchOrder(order, who);
  const bid = state.bids.find((b) => b.id === order.bidId);
  const names = codes.map(countryName).join(', ');
  if (roleOf(who) === ROLES.PM) {
    const markets = (order.additionalMarkets || []).filter((m) => codes.includes(m.code));
    const detail = markets.map((m) => `${countryName(m.code)}${Number.isFinite(m.n) ? ` N=${m.n}` : ''}`).join(', ') || names;
    if (!order.changes) order.changes = [];
    const item = { field: 'markets', label: `Additional market${codes.length === 1 ? '' : 's'} ${action}`, from: action === 'added' ? '' : names, to: action === 'removed' ? '' : detail };
    order.changes.push({ id: uuid(), at: new Date().toISOString(), who, role: ROLES.PM, items: [item], note: '', salesRequest: null });
    notify(state, { type: 'orderChange', to: [bid?.assignedTo || order.bidOwner, order.raisedBy], order, by: who, title: `${order.projectId} changed by ${who}`, text: `Additional market${codes.length === 1 ? '' : 's'} ${action}: ${detail}` });
  }
  if (!bid) return;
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

// ---------- post-order helpers ----------

// The N that differ from the order's current N: { [lineKey]: n }. Each must be a whole number, 1–100,000.
const changedN = (order, n = {}) => {
  const lines = currentLines(order);
  const out = {};
  Object.entries(n || {}).forEach(([key, raw]) => {
    const line = lines.find((l) => l.key === key);
    if (!line || String(raw ?? '').trim() === '') return;
    const v = Number(raw);
    if (!Number.isInteger(v) || v < 1 || v > 100000) throw new ApiError('Whole number, 1–100,000', { field: `n:${key}` });
    if (v !== line.n) out[key] = v;
  });
  return out;
};

// An N revision waiting for approval: the new value is worked out from the order's priced specs.
const createRevision = (state, order, who, { nByKey, reason, approver }) => {
  const lines = currentLines(order);
  const { value } = valueWithN(order, nByKey);
  const at = new Date().toISOString();
  const revision = {
    id: uuid(),
    at,
    who,
    reason,
    approver,
    lines: Object.entries(nByKey).map(([key, to]) => {
      const l = lines.find((x) => x.key === key);
      return { key, code: l.code, group: l.group, from: l.n, to, cpi: l.cpi };
    }),
    fromValue: order.total,
    toValue: value,
    status: 'pending',
    decidedAt: null,
    decidedBy: '',
    decisionNote: '',
  };
  order.revisions = [...(order.revisions || []), revision];
  const money = (v) => formatMoney(v, order.currency);
  const text = `N revision requested from ${approver}: ${money(revision.fromValue)} → ${money(value)} (${reason})`;
  order.history.push({ id: uuid(), type: 'revision', at, who, text });
  const bid = state.bids.find((b) => b.id === order.bidId);
  if (bid) log(bid, who, 'order', `${order.projectId}: ${text}`);
  notify(state, { type: 'revision', to: [MANAGERS, bid?.assignedTo], order, by: who, title: `N revision on ${order.projectId} waiting for approval`, text });
  return revision;
};

// ---------- history lines and report rows ----------

// One line per market of each target group of every quoted (or ordered) bid, in USD, for the CPI / IR references.
const quoteLines = (state) =>
  state.bids
    .filter((b) => b.submittedAt || ordersOf(state, b.id).length)
    .flatMap((b) => {
      const order = ordersOf(state, b.id)[0];
      const rate = Number(order?.fxRate) || 1;
      const ordered = new Map((order?.scope || []).flatMap((g) => (g.markets || []).map((m) => [`${g.id}:${m.code}`, m.cpi / rate])));
      return scopeRows(specsFromBid(b)).flatMap((g) =>
        g.markets
          .filter((m) => Number.isFinite(m.cpi))
          .map((m) => ({
            bidId: b.id,
            code: b.code,
            client: b.client,
            owner: b.assignedTo,
            status: b.status,
            reason: b.statusReason,
            at: b.submittedAt || b.receivedAt,
            studyType: b.studyType || '',
            segments: g.segments,
            group: g.label,
            country: m.code,
            loi: g.loi,
            ir: g.ir,
            n: m.n,
            cpiUsd: roundCents(m.cpi),
            finalCpiUsd: ordered.has(`${g.id}:${m.code}`) ? roundCents(ordered.get(`${g.id}:${m.code}`)) : null,
          })),
      );
    });

const reportBid = (state, b) => ({
  id: b.id,
  code: b.code,
  client: b.client,
  owner: b.assignedTo,
  status: b.status,
  reason: b.statusReason,
  segments: b.segments,
  studyType: b.studyType || '',
  receivedAt: b.receivedAt,
  firstAssignedAt: b.firstAssignedAt || null,
  submittedAt: b.submittedAt,
  closedAt: b.closedAt || null,
  valueUsd: roundCents(specsTotal(specsFromBid(b))),
  acknowledged: acknowledgementsOf(b).length > 0,
  ackDueAt: latestAck(b)?.dueAt || null,
  followUps: (b.followUps || []).length,
  lastFollowUpAt: (b.followUps || []).map((f) => f.at).sort().pop() || null,
  lastClientAt: lastClientAt(b),
  lastQuotedAt: b.lastQuotedAt || b.submittedAt || null,
  orders: ordersOf(state, b.id).length,
});

const reportOrder = (state, o) => {
  const bid = state.bids.find((b) => b.id === o.bidId);
  const rate = Number(o.fxRate) || 1;
  const check = closureCheck(o);
  const lines = currentLines(o);
  const n = lines.reduce((sum, l) => sum + (Number.isFinite(l.n) ? l.n : 0), 0);
  return {
    id: o.id,
    projectId: o.projectId,
    bidId: o.bidId,
    bidCode: o.bidCode,
    client: o.client,
    owner: bid?.assignedTo || o.bidOwner || '',
    pmName: o.pmName,
    raisedBy: o.raisedBy,
    receivedAt: o.receivedAt,
    assignDurationMs: orderTracking(o).assignDurationMs,
    studyType: o.studyType || bid?.studyType || '',
    currency: o.currency,
    totalUsd: roundCents((o.total || 0) / rate),
    originalTotalUsd: roundCents(originalValue(o) / rate),
    gm: Number.isFinite(o.gm) ? o.gm : null,
    n,
    achievedN: o.closure && Object.keys(o.closure.achieved || {}).length ? Object.values(o.closure.achieved).reduce((sum, v) => sum + v, 0) : null,
    avgCpiUsd: n ? roundCents(lines.reduce((sum, l) => sum + (Number.isFinite(l.n) && Number.isFinite(l.cpi) ? l.n * l.cpi : 0), 0) / n / rate) : null,
    status: orderStatus(o),
    project: Boolean(o.project),
    closed: Boolean(o.closure),
    closingUsd: check ? roundCents(check.value / rate) : null,
    diffUsd: check ? roundCents(check.diff / rate) : null,
    mismatch: Boolean(check?.mismatch),
    changes: (o.changes || []).length,
    pendingRevision: Boolean(pendingRevision(o)),
  };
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
      const attachments = cleanAttachments(payload.attachments);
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
            attachments,
          },
        ],
      });
      log(bid, who, 'received', `Bid logged by ${who}`);
      if (bid.assignedTo) log(bid, who, 'assign', `Assigned to ${bid.assignedTo}`);
      flagDuplicates(state, bid);
      state.bids.push(bid);
      return view(state, bid);
    }),

  // Possible duplicates of a request being logged by hand ({ client, contactEmail, subject }), for the Create Bid
  // page: [{ id, code, client, subject, contactEmail, receivedAt, status, score, sameSubject, sameContact }].
  findDuplicates: (query) =>
    request(
      (state) =>
        duplicateCandidates(state.bids, query).map(({ bid, score, sameSubject, sameContact }) => ({
          id: bid.id,
          code: bid.code,
          client: bid.client,
          subject: bid.subject,
          contactEmail: bid.contactEmail,
          receivedAt: bid.receivedAt,
          status: bid.status,
          score,
          sameSubject,
          sameContact,
        })),
      { min: 120, max: 260 },
    ),

  // Adds an email the client sent (pasted on Create Bid) to an existing bid's thread instead of logging a new bid.
  addToThread: (id, payload, who) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      if (!isEmail(payload.contactEmail)) throw new ApiError('Enter a valid sender email.', { field: 'contactEmail' });
      requireText(payload.subject, 'Subject is required.', 'subject');
      requireText(payload.body, 'Paste the client email.', 'body');
      const ccError = emailListError(payload.cc);
      if (ccError) throw new ApiError(ccError, { field: 'cc' });
      const email = payload.contactEmail.trim();
      const name = String(payload.contactName || '').trim() || email;
      const message = {
        id: uuid(),
        direction: 'in',
        from: { name, email },
        to: [BIDS_INBOX],
        cc: withSalesCc(parseEmailList(payload.cc), [email]),
        at: new Date().toISOString(),
        subject: payload.subject.trim(),
        body: payload.body.trim(),
        attachments: cleanAttachments(payload.attachments),
        reply: true,
        readBy: [who],
        revision: looksLikeRevision(payload.body),
        addedBy: who,
      };
      bid.thread.push(message);
      log(bid, who, 'reply', `Client email from ${name} added to the thread by ${who} (not logged as a new bid)`);
      if (message.revision) log(bid, who, 'specs', 'The client email may change the requirements: review the specs');
      return view(state, bid);
    }),

  // "Not a duplicate": the bid keeps its own thread and is no longer flagged against `otherId`.
  dismissDuplicate: (id, otherId, who) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      bid.dismissedDuplicates = [...new Set([...(bid.dismissedDuplicates || []), otherId])];
      const other = state.bids.find((b) => b.id === otherId);
      log(bid, who, 'received', `Marked as not a duplicate of ${other?.code || 'the other bid'}`);
      return view(state, bid);
    }),

  // Merges a duplicate bid into the bid it duplicates: its emails and notes move to that bid's thread and the
  // duplicate is removed. Only a bid nobody has worked on yet (no saved specs, quote or order) can be merged.
  mergeDuplicate: (id, intoId, who) =>
    mutate((state) => {
      requireSales(who);
      const dup = findBid(state, id);
      const target = findBid(state, intoId);
      if (dup.id === target.id) throw new ApiError('A bid cannot be merged into itself.');
      if (ordersOf(state, dup.id).length || dup.submittedAt || dup.specsSavedAt) {
        throw new ApiError(`${dup.code} already has specs, a quote or an order. Close it as ${BID_STATUS.CLOSED} instead of merging it.`, { status: 409 });
      }
      dup.thread.forEach((m) => {
        target.thread.push(m.direction === 'in' ? { ...m, reply: true, readBy: m.readBy || [], mergedFrom: dup.code } : { ...m, mergedFrom: dup.code });
      });
      target.thread.sort((a, b) => (a.at < b.at ? -1 : 1));
      target.internalNotes = [...(target.internalNotes || []), ...(dup.internalNotes || [])];
      log(target, who, 'received', `Duplicate ${dup.code} merged into this bid: ${dup.thread.length} email${dup.thread.length === 1 ? '' : 's'} added to the thread`);
      state.bids = state.bids.filter((b) => b.id !== dup.id);
      state.bids.forEach((b) => {
        b.possibleDuplicates = (b.possibleDuplicates || []).filter((x) => x !== dup.id);
      });
      state.notifications = state.notifications.filter((n) => n.bidId !== dup.id);
      return view(state, target);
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
        const bids = [];
        const threaded = [];
        const duplicates = [];
        batch.forEach((email, i) => {
          const at = new Date(now - (batch.length - i) * 60000).toISOString();
          const message = { ...inboundMessage({ ...email, at }), id: uuid() };
          // An email on an existing thread (a reply, revised requirements) goes to that bid: never a new bid.
          const match = matchThread(state, message);
          if (match) {
            threaded.push(attachToThread(state, match.bid, message, match.by));
            return;
          }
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
          const found = flagDuplicates(state, bid);
          state.bids.push(bid);
          if (found.length) duplicates.push({ code: bid.code, of: found.map((c) => c.bid.code) });
          bids.push(summarize(state, bid, who));
        });
        if (threaded.length) setTimeout(repliesChanged);
        return { bids, replies, threaded, duplicates };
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
      requireAssignedFirst(bid);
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
      bid.specsRev = (bid.specsRev || 0) + 1;
      bid.specsSavedBy = who;
      bid.specsSavedAt = new Date().toISOString();
      return view(state, bid);
    }),

  // Bid Lost / Rejected / Passed stops the bid's workflow; with notifyClient the client is emailed on the bid's thread
  // that we cannot go ahead (reply.closingEmail). Any other status reopens a closed bid.
  // `phrase` completes "...due to <phrase>" in the Lost / Pass email; `sections` is its wording edited for this email.
  setStatus: (id, status, reason, who, { notifyClient = false, phrase, sections } = {}) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      requireAssignedFirst(bid);
      if (!BID_STATUSES.includes(status)) throw new ApiError('Unknown status.');
      // Reopening keeps its reason (see reopen).
      if (isClosedBid(bid) && status !== BID_STATUS.CLOSED) throw new ApiError('Reopen the bid with Reopen Bid: say why it is reopened.', { status: 409 });
      if (sections) {
        const errors = templateErrors('closing', sections);
        if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], { field: 'message' });
      }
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
        const email = closingEmail(view(state, bid), who, { reason: why, phrase, sections });
        pushClientNotice(bid, who, email, { closing: true });
        log(bid, who, 'email', `Closing email sent to ${email.to.join(', ')}: unable to proceed with this request`);
      }
      return view(state, bid);
    }),

  // The rate card is assigned by the system: whatever rateCardId the client sends is ignored.
  // `baseRev` is the specs revision the draft started from: when someone else saved the specs since, the save is
  // refused with a ConflictError (who and when), unless `force` (the user chose to overwrite their changes).
  saveSpecs: (id, specs, who, { baseRev, force = false } = {}) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      requireOpen(bid);
      requireAssignedFirst(bid);
      if (!bid.studyType) throw new ApiError(STUDY_TYPE_FIRST, { status: 409, field: 'studyType' });
      if (!force && Number.isInteger(baseRev) && baseRev !== (bid.specsRev || 0)) {
        throw new ConflictError(
          `${bid.specsSavedBy || 'Someone'} saved changes to the specs of ${bid.code} at ${formatDateTime(bid.specsSavedAt)} while you were editing.`,
          { by: bid.specsSavedBy || '', at: bid.specsSavedAt || null },
        );
      }
      const rows = (Array.isArray(specs.rows) ? specs.rows : []).map(normalizeRow);
      const next = {
        rateCardId: bid.specs?.rateCardId || DEFAULT_RATE_CARD,
        include: { ...DEFAULT_INCLUDE, ...(specs.include || {}) },
        rows,
        columns: (Array.isArray(specs.columns) ? specs.columns : []).map((c) => settleOverallN(normalizeColumn(c, rows))),
        fieldworkDays: String(specs.fieldworkDays ?? '').trim(),
        devices: normalizeDevices(specs.devices),
        ...extraSpecFields(specs),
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
      const srBefore = specialLabel(bid.specs?.special, bid.specs?.specialOther);
      const srAfter = specialLabel(next.special, next.specialOther);
      if (srBefore !== srAfter) log(bid, who, 'specs', `Special requirements set to ${srAfter || 'none'}`);
      bid.segments = segments;
      bid.specs = next;
      bid.specsRev = (bid.specsRev || 0) + 1;
      bid.specsSavedBy = who;
      bid.specsSavedAt = new Date().toISOString();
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
        requireAssignedFirst(bid);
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
        if (markSubmitted) {
          requireOpen(bid);
          // Mandatory fields: nothing is submitted without a Study Type, complete saved specs and the quote.
          if (!bid.studyType) throw new ApiError(STUDY_TYPE_FIRST, { status: 422, field: 'studyType' });
          if (!isComplete(specsFromBid(bid))) {
            throw new ApiError('Complete the essential specs (LOI, IR, markets, N and CPI for every market) and save them before submitting the bid.', { status: 422, field: 'specs' });
          }
          if (!String(message.html ?? '').includes(QUOTE_ATTR)) throw new ApiError('Insert the quote from Specs into the email before submitting the bid.', { status: 422, field: 'body' });
        }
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
          bid.lastQuotedAt = new Date().toISOString();
          queueDemoReply(state, bid, subject);
        }
        return view(state, bid);
      },
      { min: 600, max: 1000 },
    ),

  // Acknowledge: tells the client the bid is being reviewed and when they will hear back ({ amount, unit }, e.g.
  // 2 hours). The email answers the client's latest email on the bid's thread; it and the committed response
  // time are kept in bid.acknowledgements. A bid can be acknowledged again (to give a new time) until its quote is sent.
  acknowledge: (id, { amount, unit, sections } = {}, who) =>
    mutate(
      (state) => {
        requireSales(who);
        const bid = findBid(state, id);
        requireAssignedFirst(bid);
        if (sections) {
          const errors = templateErrors(ackTemplateKey(bid), sections);
          if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], { field: 'message' });
        }
        if (!canAcknowledge(bid)) {
          throw new ApiError(
            bid.submittedAt ? 'The quote has already been sent for this bid, so it no longer needs an acknowledgement.' : `Only bids in ${BID_STATUS.IN_PROGRESS} can be acknowledged.`,
            { status: 409 },
          );
        }
        const duration = ackDuration(amount, unit);
        if (duration.error) throw new ApiError(duration.error, { field: 'duration' });
        const email = acknowledgementEmail(view(state, bid), who, duration, sections);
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
        touchOrder(order, who);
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
        ['orderType', 'methodology', 'currency', 'currencyOther', 'fxRate', 'gm'].forEach((field) => {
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
          // The client's files from the bid emails go with the order, next to the ones attached now.
          documents: [...clientAttachments(bid), ...cleanDocuments(input.documents, { who })],
          gm: String(input.gm ?? '').trim() === '' ? null : roundCents(Number(input.gm)),
          additionalMarkets: [],
          changes: [],
          revisions: [],
          rev: 0,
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
        order.originalTotal = order.total;
        // The internal New Order mail (Template_DX "Order Mail") goes to the PM team inbox.
        const mail = orderMail(order, who);
        order.emails.push({ id: uuid(), type: 'orderMail', at: now, pmName: 'PM team', ...mail });
        order.history.push({ id: uuid(), type: 'orderMail', at: now, who, to: mail.to });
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
      requireUser(who);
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
      requireUser(who);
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
        touchOrder(order, who);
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

  // ---------- study type, reopening ----------

  // The Study Type is chosen before the specs are worked on, and can be changed later (it is logged).
  setStudyType: (id, { studyType, studyTypeOther = '' } = {}, who) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      requireOpen(bid);
      requireAssignedFirst(bid);
      if (!STUDY_TYPES.some((t) => t.code === studyType)) throw new ApiError('Choose the study type.', { field: 'studyType' });
      const other = studyType === ORDER_TYPE_OTHERS ? String(studyTypeOther || '').trim().slice(0, 80) : '';
      if (studyType === ORDER_TYPE_OTHERS && !other) throw new ApiError('Enter the study type.', { field: 'studyTypeOther' });
      const before = studyTypeLabel(bid.studyType, bid.studyTypeOther);
      const after = studyTypeLabel(studyType, other);
      if (before !== after) {
        bid.studyType = studyType;
        bid.studyTypeOther = other;
        log(bid, who, 'specs', before ? `Study type changed from ${before} to ${after}` : `Study type set to ${after}`);
      }
      return view(state, bid);
    }),

  // Reopens a bid marked Bid Lost / Rejected / Passed, e.g. when the client revises the targeting or the specs.
  // The reason is kept in bid.reopenings; the bid goes back to `status` (In Progress by default).
  reopen: (id, { status = BID_STATUS.IN_PROGRESS, reason, note = '' } = {}, who) =>
    mutate((state) => {
      requireSales(who);
      const bid = findBid(state, id);
      if (!isClosedBid(bid)) throw new ApiError(`${bid.code} is not ${BID_STATUS.CLOSED}.`, { status: 409 });
      if (status === BID_STATUS.CLOSED || !BID_STATUSES.includes(status)) throw new ApiError('Choose the status the bid goes back to.', { field: 'status' });
      if (status === BID_STATUS.ORDERED && !ordersOf(state, id).length) throw new ApiError('The bid has no order: reopen it as Bid In Progress.', { status: 409, field: 'status' });
      if (status === BID_STATUS.SUBMITTED && !bid.submittedAt) throw new ApiError('No quote was sent for this bid: reopen it as Bid In Progress.', { status: 409, field: 'status' });
      const why = String(reason || '').trim();
      if (!why) throw new ApiError('Say why the bid is reopened.', { field: 'reason' });
      const details = String(note || '').trim().slice(0, 300);
      const previous = bid.statusReason;
      setBidStatus(bid, status, '', who);
      bid.reopenings = [...(bid.reopenings || []), { id: uuid(), at: new Date().toISOString(), who, reason: why, note: details, previousReason: previous, status }];
      log(bid, who, 'status', `Bid reopened as ${status}: ${why}${details ? ` (${details})` : ''}`);
      return view(state, bid);
    }),

  // ---------- internal notes and notifications ----------

  // A note between Sales and the PM team about a bid, or one of its orders (`orderId`). It never goes to the client.
  // The other side is notified: Sales when the PM writes, the order's PM when Sales or a Manager / TL writes.
  addInternalNote: (id, { text, orderId = null } = {}, who) =>
    mutate((state) => {
      const user = requireUser(who);
      const bid = findBid(state, id);
      const body = String(text || '').trim();
      if (!body) throw new ApiError('Write a note first.', { field: 'text' });
      if (body.length > 2000) throw new ApiError('A note can be up to 2,000 characters.', { field: 'text' });
      const orders = ordersOf(state, id);
      const order = orderId ? orders.find((o) => o.id === orderId || o.projectId === orderId) : null;
      if (orderId && !order) throw new ApiError('Order not found.', { status: 404 });
      const note = { id: uuid(), at: new Date().toISOString(), who, role: user.role, text: body, orderId: order?.id || null, projectId: order?.projectId || null };
      bid.internalNotes = [...(bid.internalNotes || []), note];
      const pms = (order ? [order] : orders).map((o) => o.pmName);
      const to = user.role === ROLES.PM ? [bid.assignedTo, ...orders.map((o) => o.raisedBy)] : [...pms, user.role === ROLES.MANAGER ? bid.assignedTo : null];
      notify(state, { type: 'note', to, bid, order, by: who, title: `Internal note from ${who}`, text: body, tab: order ? 'order' : 'email' });
      return view(state, bid);
    }),

  // Unread notifications of `who`, newest first.
  notifications: (who) =>
    request(
      (state) => {
        const user = userByName(who);
        return clone(state.notifications.filter((n) => isRecipient(n, user) && !n.readBy.includes(who)).sort((a, b) => (a.at < b.at ? 1 : -1)));
      },
      { min: 50, max: 150 },
    ),

  // Marks notifications read for `who`: `ids`, or all of theirs with 'all'.
  markNotificationsRead: (ids, who) =>
    mutate(
      (state) => {
        const user = userByName(who);
        let count = 0;
        state.notifications.forEach((n) => {
          if (!isRecipient(n, user) || n.readBy.includes(who)) return;
          if (ids !== 'all' && !ids.includes(n.id)) return;
          n.readBy.push(who);
          count += 1;
        });
        if (count) setTimeout(notificationsChanged);
        return count;
      },
      { min: 50, max: 150 },
    ),

  // ---------- follow-up tracker ----------

  // Bids whose quote was submitted: when it was sent, the follow-ups since and whether the client answered.
  followUpList: (who) =>
    request((state) =>
      state.bids
        .filter((b) => b.status === BID_STATUS.SUBMITTED)
        .map((b) => {
          const quotedAt = b.lastQuotedAt || b.submittedAt;
          const followUps = b.followUps || [];
          const lastFollowUpAt = followUps.map((f) => f.at).sort().pop() || null;
          const clientAt = lastClientAt(b);
          const feedback = Boolean(clientAt && quotedAt && clientAt > quotedAt);
          return {
            id: b.id,
            code: b.code,
            client: b.client,
            contactName: b.contactName,
            contactEmail: b.contactEmail,
            subject: b.subject,
            owner: b.assignedTo,
            quotedAt,
            followUps: followUps.length,
            lastFollowUpAt,
            lastContactAt: [quotedAt, lastFollowUpAt].filter(Boolean).sort().pop(),
            lastClientAt: clientAt,
            feedback,
            unreadReplies: b.thread.filter((m) => isUnreadReply(m, who)).length,
            ...bidValues(specsFromBid(b)),
            projectIds: ordersOf(state, b.id).map((o) => o.projectId),
          };
        })
        .sort((a, b) => (a.lastContactAt < b.lastContactAt ? -1 : 1)),
    ),

  // Sends a follow-up on a submitted quote (Follow-up 1 the first time, Follow-up 2 after that, or `key`), on the
  // bid's thread. `sections` is the wording edited for this email.
  sendFollowUp: (id, { key, sections } = {}, who) =>
    mutate(
      (state) => {
        requireSales(who);
        const bid = findBid(state, id);
        requireAssignedFirst(bid);
        if (bid.status !== BID_STATUS.SUBMITTED) throw new ApiError(`Only bids in ${BID_STATUS.SUBMITTED} are followed up.`, { status: 409 });
        const used = key || followUpTemplateFor((bid.followUps || []).length);
        if (!['followUp1', 'followUp2'].includes(used)) throw new ApiError('Unknown follow-up template.');
        if (sections) {
          const errors = templateErrors(used, sections);
          if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], { field: 'message' });
        }
        const email = followUpEmail(view(state, bid), who, { key: used, sections });
        const n = (bid.followUps || []).length + 1;
        const message = pushClientNotice(bid, who, email, { followUp: { n, key: used } });
        bid.followUps = [...(bid.followUps || []), { id: uuid(), at: message.at, who, key: used, n, to: email.to, messageId: message.id }];
        log(bid, who, 'email', `Follow-up ${n} sent to ${email.to.join(', ')}: quote awaiting feedback`);
        return view(state, bid);
      },
      { min: 500, max: 900 },
    ),

  // ---------- templates ----------

  templateSettings: () => request((state) => clone(state.settings), { min: 80, max: 200 }),

  // Saves the wording of template `key` ({ [sectionKey]: lines }); the format (greeting, table, signature, trail)
  // and the required placeholders stay.
  saveTemplate: (key, sections, who) =>
    mutate((state) => {
      requireSales(who);
      const std = standardTemplate(key);
      if (!std) throw new ApiError('Unknown template.', { status: 404 });
      const cleaned = Object.fromEntries(std.sections.map((sec) => [sec.key, (sections?.[sec.key] || []).map((l) => String(l).trim()).filter(Boolean).slice(0, 20)]));
      const errors = templateErrors(key, cleaned);
      if (Object.keys(errors).length) throw new ApiError(Object.values(errors)[0], { field: Object.keys(errors)[0] });
      state.settings.templates[key] = { sections: cleaned, updatedAt: new Date().toISOString(), updatedBy: who };
      return clone(state.settings);
    }),

  resetTemplate: (key, who) =>
    mutate((state) => {
      requireSales(who);
      delete state.settings.templates[key];
      return clone(state.settings);
    }),

  // The pass reasons offered when a bid is passed / rejected, with the words used in the Lost / Pass email.
  savePassReasons: (list, who) =>
    mutate((state) => {
      requireSales(who);
      const cleaned = (Array.isArray(list) ? list : []).map((r) => ({ label: String(r.label || '').trim().slice(0, 40), phrase: String(r.phrase || '').trim().slice(0, 120) }));
      const error = passReasonErrors(cleaned);
      if (error) throw new ApiError(error, { field: 'passReasons' });
      state.settings.passReasons = cleaned;
      return clone(state.settings);
    }),

  // ---------- history, insights and reports ----------

  // One line per market of each target group of every quoted bid (see insights.js), in USD.
  quoteHistory: () => request((state) => quoteLines(state), { min: 150, max: 350 }),

  // Everything the management reports need, in USD (see reports.js).
  reportData: () =>
    request(
      (state) => ({
        bids: state.bids.map((b) => reportBid(state, b)),
        orders: state.orders.map((o) => reportOrder(state, o)),
        owners: BID_OWNERS,
        generatedAt: new Date().toISOString(),
      }),
      { min: 200, max: 450 },
    ),

  // Automated workload allocation (Manager / TL): every unassigned open bid, oldest first, goes to the team member
  // with the fewest bids in progress. Resolves with { assignments: [{ id, code, owner }], load }.
  autoAssign: (who) =>
    mutate((state) => {
      const user = requireSales(who);
      if (!isManager(user)) throw new ApiError('Only a Manager / TL can allocate bids automatically.', { status: 403 });
      const load = Object.fromEntries(BID_OWNERS.map((n) => [n, state.bids.filter((b) => b.assignedTo === n && b.status === BID_STATUS.IN_PROGRESS).length]));
      const now = new Date().toISOString();
      const open = state.bids.filter((b) => !b.assignedTo && !isClosedBid(b)).sort((a, b) => (a.receivedAt < b.receivedAt ? -1 : 1));
      const assignments = open.map((bid) => {
        const owner = BID_OWNERS.slice().sort((a, b) => load[a] - load[b])[0];
        load[owner] += 1;
        bid.assignedTo = owner;
        if (!bid.firstAssignedAt) bid.firstAssignedAt = now;
        log(bid, who, 'assign', `Assigned to ${owner} (automatic workload allocation)`);
        notify(state, { type: 'assigned', to: [owner], bid, by: who, title: `${bid.code} assigned to you`, text: `${bid.client}: ${bid.subject}` });
        return { id: bid.id, code: bid.code, owner };
      });
      return { assignments, load };
    }),

  // ---------- after the order: documents, spec changes, N revisions, closure ----------

  // Documents added to an order after it was raised (by the PM or Sales). Client files from the bid emails are on
  // the order already.
  addOrderDocuments: (orderId, documents, who) =>
    mutate((state) => {
      requireUser(who);
      const order = findOrder(state, orderId);
      const current = order.documents || [];
      const added = cleanDocuments(documents, { source: roleOf(who) === ROLES.PM ? 'pm' : 'sales', who });
      if (!added.length) throw new ApiError('Choose at least one document.', { field: 'documents' });
      if (current.length + added.length > MAX_DOCUMENTS * 2) throw new ApiError(`An order can hold up to ${MAX_DOCUMENTS * 2} documents.`, { field: 'documents' });
      startTracking(order);
      touchOrder(order, who);
      order.documents = [...current, ...added];
      const names = added.map((d) => d.name).join(', ');
      order.history.push({ id: uuid(), type: 'documents', at: new Date().toISOString(), who, text: names });
      const bid = state.bids.find((b) => b.id === order.bidId);
      if (bid) log(bid, who, 'order', `Documents added to ${order.projectId}: ${names}`);
      const to = roleOf(who) === ROLES.PM ? [bid?.assignedTo, order.raisedBy] : [order.pmName];
      notify(state, { type: 'documents', to, order, by: who, title: `Documents added to ${order.projectId}`, text: names });
      return orderRow(state, order);
    }),

  // Removes a document added after the order was raised; the client's own files stay.
  removeOrderDocument: (orderId, docId, who) =>
    mutate((state) => {
      const user = requireUser(who);
      const order = findOrder(state, orderId);
      const doc = (order.documents || []).find((d) => d.id === docId);
      if (!doc) throw new ApiError('This document was already removed.', { status: 404 });
      if (doc.source === 'client') throw new ApiError('Documents from the client emails stay on the order.', { status: 409 });
      if (doc.addedBy && doc.addedBy !== who && !isManager(user)) throw new ApiError(`Only ${doc.addedBy} or a Manager / TL can remove this document.`, { status: 403 });
      startTracking(order);
      touchOrder(order, who);
      order.documents = order.documents.filter((d) => d.id !== docId);
      order.history.push({ id: uuid(), type: 'documents', at: new Date().toISOString(), who, text: `${doc.name} removed` });
      return orderRow(state, order);
    }),

  // Specification changes after the order (by the PM, without going through Sales): device criteria, special
  // requirements (FC / ET), and sample size per market. Additional markets have their own calls. A sample size change
  // alters the order value, so it becomes an N revision waiting for approval (approver). `involveSales` asks the
  // Sales owner for input with `salesMessage`. Logged on the order and the bid under the same DXQ / DXD reference,
  // and the Sales owner is notified.
  changeOrderSpecs: (orderId, payload = {}, who) =>
    mutate((state) => {
      requireUser(who);
      const order = findOrder(state, orderId);
      const bid = state.bids.find((b) => b.id === order.bidId);
      if (isClosedBid(bid)) throw new ApiError(`Bid ${order.bidCode} is ${BID_STATUS.CLOSED}: its orders cannot change.`, { status: 409 });
      if (order.closure) throw new ApiError(`${order.projectId} is closed: its specs cannot change any more.`, { status: 409 });
      requireOrderRev(order, payload.baseRev);
      const next = {
        devices: normalizeDevices(payload.devices ?? order.devices),
        special: normalizeSpecial(payload.special ?? order.special),
        specialOther: String(payload.specialOther ?? order.specialOther ?? '').trim().slice(0, 120),
      };
      if (!next.devices.length) throw new ApiError('Choose at least one device.', { field: 'devices' });
      const items = specFieldChanges(order, next);
      const nByKey = changedN(order, payload.n);
      const sizeItems = sampleChanges(order, nByKey);
      const message = String(payload.salesMessage || '').trim();
      if (payload.involveSales && !message) throw new ApiError('Tell Sales what you need from them.', { field: 'salesMessage' });
      if (!items.length && !sizeItems.length && !payload.involveSales) throw new ApiError('Nothing was changed.', { field: 'form' });
      if (sizeItems.length) {
        if (pendingRevision(order)) throw new ApiError('An N revision is already waiting for approval. Wait for the decision, or withdraw it first.', { status: 409, field: 'n' });
        if (!ORDER_APPROVERS.includes(payload.approver)) throw new ApiError('Choose who should approve the new order value.', { field: 'approver' });
      }
      startTracking(order);
      touchOrder(order, who);
      Object.assign(order, next);
      const salesRequest = payload.involveSales ? { status: 'open', message, at: new Date().toISOString(), by: who, reply: '', repliedBy: '', repliedAt: null } : null;
      recordOrderChange(state, order, who, [...items, ...sizeItems.map((i) => ({ ...i, label: `${i.label} (sent for approval)` }))], { note: payload.note, salesRequest });
      if (sizeItems.length) createRevision(state, order, who, { nByKey, reason: String(payload.note || '').trim() || 'Sample size changed after the order', approver: payload.approver });
      return orderRow(state, order);
    }),

  // Sales answers the PM's request for input on a change; the request is closed and the PM is told.
  answerSalesRequest: (orderId, changeId, { reply } = {}, who) =>
    mutate((state) => {
      requireSales(who);
      const order = findOrder(state, orderId);
      const change = (order.changes || []).find((c) => c.id === changeId);
      if (!change?.salesRequest) throw new ApiError('This request was not found.', { status: 404 });
      if (change.salesRequest.status !== 'open') throw new ApiError('This request was already answered.', { status: 409 });
      const text = String(reply || '').trim();
      if (!text) throw new ApiError('Write your answer first.', { field: 'reply' });
      touchOrder(order, who);
      Object.assign(change.salesRequest, { status: 'resolved', reply: text.slice(0, 1000), repliedBy: who, repliedAt: new Date().toISOString() });
      startTracking(order);
      order.history.push({ id: uuid(), type: 'salesReply', at: change.salesRequest.repliedAt, who, text });
      const bid = state.bids.find((b) => b.id === order.bidId);
      if (bid) log(bid, who, 'order', `${who} answered the PM on ${order.projectId}: ${text}`);
      notify(state, { type: 'salesReply', to: [change.who, order.pmName], order, by: who, title: `${who} answered on ${order.projectId}`, text });
      return orderRow(state, order);
    }),

  // Approval request to revise the order's N after commissioning, from the final allocation (`n` = { [lineKey]: n }).
  // The order value changes only once a Manager / TL records the approval.
  requestOrderRevision: (orderId, { n, reason, approver, baseRev } = {}, who) =>
    mutate((state) => {
      requireUser(who);
      const order = findOrder(state, orderId);
      const bid = state.bids.find((b) => b.id === order.bidId);
      if (isClosedBid(bid)) throw new ApiError(`Bid ${order.bidCode} is ${BID_STATUS.CLOSED}: its orders cannot change.`, { status: 409 });
      if (order.closure) throw new ApiError(`${order.projectId} is closed: its N cannot be revised any more.`, { status: 409 });
      requireOrderRev(order, baseRev);
      if (pendingRevision(order)) throw new ApiError('An N revision is already waiting for approval.', { status: 409 });
      const nByKey = changedN(order, n);
      if (!Object.keys(nByKey).length) throw new ApiError('Change the N of at least one market.', { field: 'n' });
      requireText(reason, 'Give the reason for the revision (e.g. the final allocation).', 'reason');
      if (!ORDER_APPROVERS.includes(approver)) throw new ApiError('Choose who should approve.', { field: 'approver' });
      startTracking(order);
      touchOrder(order, who);
      createRevision(state, order, who, { nByKey, reason: String(reason).trim(), approver });
      return orderRow(state, order);
    }),

  decideOrderRevision: (orderId, revisionId, { approve, note = '' } = {}, who) =>
    mutate((state) => {
      if (!canApproveOrders(userByName(who))) throw new ApiError('Only a Manager / TL can approve or reject the revision.', { status: 403 });
      const order = findOrder(state, orderId);
      const revision = (order.revisions || []).find((r) => r.id === revisionId);
      if (!revision || revision.status !== 'pending') throw new ApiError('There is no revision waiting for a decision.', { status: 409 });
      startTracking(order);
      touchOrder(order, who);
      const at = new Date().toISOString();
      Object.assign(revision, { status: approve ? 'approved' : 'rejected', decidedAt: at, decidedBy: who, recordedBy: who, decisionNote: String(note || '').trim() });
      const money = (v) => formatMoney(v, order.currency);
      if (approve) {
        const { value, specs } = valueWithN(order, Object.fromEntries(revision.lines.map((l) => [l.key, l.to])));
        if (specs) {
          order.pricedSpecs = specs;
          order.scope = rebuiltScope(order, specs);
        }
        revision.toValue = value;
        order.total = value;
        order.totalUsd = roundCents(value / (Number(order.fxRate) || 1));
      }
      const text = `${revision.approver} ${approve ? 'approved' : 'rejected'} the N revision of ${order.projectId}: ${money(revision.fromValue)} → ${money(revision.toValue)}${revision.decisionNote ? ` (${revision.decisionNote})` : ''}`;
      order.history.push({ id: uuid(), type: 'revision', at, who, text });
      const bid = state.bids.find((b) => b.id === order.bidId);
      if (bid) log(bid, who, 'order', text);
      notify(state, { type: 'revision', to: [revision.who, bid?.assignedTo, order.pmName], order, by: who, title: `N revision ${approve ? 'approved' : 'rejected'}: ${order.projectId}`, text });
      return orderRow(state, order);
    }),

  withdrawOrderRevision: (orderId, revisionId, who) =>
    mutate((state) => {
      const user = requireUser(who);
      const order = findOrder(state, orderId);
      const revision = (order.revisions || []).find((r) => r.id === revisionId);
      if (!revision || revision.status !== 'pending') throw new ApiError('There is no revision waiting for a decision.', { status: 409 });
      if (revision.who !== who && !isManager(user)) throw new ApiError(`Only ${revision.who} or a Manager / TL can withdraw it.`, { status: 403 });
      startTracking(order);
      touchOrder(order, who);
      revision.status = 'withdrawn';
      revision.decidedAt = new Date().toISOString();
      revision.decidedBy = who;
      order.history.push({ id: uuid(), type: 'revision', at: revision.decidedAt, who, text: 'N revision withdrawn' });
      return orderRow(state, order);
    }),

  // The PM closes the project at its final value (`value`, in the order currency; `achieved` = { [lineKey]: n }
  // completes per market). A value different from the approved order value is flagged as a mismatch, and the Sales
  // owner and the Managers / TLs are told.
  closeOrderProject: (orderId, { value, achieved = {}, note = '', baseRev } = {}, who) =>
    mutate((state) => {
      const user = requireUser(who);
      if (user.role === ROLES.SALES) throw new ApiError('Only the PM team or a Manager / TL can close the project.', { status: 403 });
      const order = findOrder(state, orderId);
      if (!order.pmName) throw new ApiError('Assign a PM to the order before closing its project.', { status: 409 });
      if (order.closure) throw new ApiError(`${order.projectId} was already closed.`, { status: 409 });
      requireOrderRev(order, baseRev);
      const amount = Number(value);
      if (!Number.isFinite(amount) || amount < 0) throw new ApiError('Enter the closing value.', { field: 'value' });
      const lines = currentLines(order);
      const done = {};
      Object.entries(achieved || {}).forEach(([key, raw]) => {
        if (!lines.some((l) => l.key === key) || String(raw ?? '').trim() === '') return;
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 0 || n > 100000) throw new ApiError('Whole number, 0–100,000', { field: `achieved:${key}` });
        done[key] = n;
      });
      startTracking(order);
      touchOrder(order, who);
      const at = new Date().toISOString();
      order.closure = { at, who, value: roundCents(amount), approvedValue: order.total, note: String(note || '').trim().slice(0, 500), achieved: done };
      const check = closureCheck(order);
      const money = (v) => formatMoney(v, order.currency);
      order.history.push({ id: uuid(), type: 'closed', at, who });
      const bid = state.bids.find((b) => b.id === order.bidId);
      const text = `Project of ${order.projectId} closed at ${money(check.value)}${check.mismatch ? `, ${signedMoney(check.diff, order.currency)} against the approved order value ${money(check.approved)}` : ', the approved order value'}`;
      if (bid) log(bid, who, 'order', text);
      if (check.mismatch) {
        notify(state, { type: 'mismatch', to: [bid?.assignedTo, order.raisedBy, MANAGERS], order, by: who, title: `Value mismatch on ${order.projectId}`, text });
      }
      return orderRow(state, order);
    }),
};
