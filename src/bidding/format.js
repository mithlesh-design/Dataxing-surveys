import { BASE_CURRENCY, BID_CODE_DIGITS, BID_CODE_PREFIX, BID_STATUS, BID_TAT_HOURS, CURRENCY_SYMBOLS, DEFAULT_SALES_CC } from './constants';

// A random Bid ID such as "DXQ-48213". The API retries until the ID is not used by another bid.
export const randomBidCode = () => {
  const min = 10 ** (BID_CODE_DIGITS - 1);
  return `${BID_CODE_PREFIX}${min + Math.floor(Math.random() * 9 * min)}`;
};

// "$" for USD, "₹" for INR ... and "AED " for a currency without a symbol here.
export const currencyPrefix = (currency = BASE_CURRENCY) => CURRENCY_SYMBOLS[currency] || (currency ? `${currency} ` : '');

export const formatMoney = (value, currency = BASE_CURRENCY) =>
  `${currencyPrefix(currency)}${(Number.isFinite(value) ? value : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const formatUsd = (value) => formatMoney(value, BASE_CURRENCY);

// "+$20.00" / "-$20.00"
export const signedMoney = (amount, currency = BASE_CURRENCY) => `${amount < 0 ? '-' : '+'}${formatMoney(Math.abs(amount), currency)}`;

export const formatDuration = (ms) => {
  const mins = Math.max(0, Math.round(ms / 60000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d}d ${rh}h` : `${d}d`;
};

/**
 * A newly received bid: never assigned to anyone yet (opening it does not count). It stops being new once it is
 * assigned, even if the assignment is cleared later, or when it is closed (Bid Lost / Rejected / Passed).
 */
export const isNewBid = (bid) =>
  !bid.assignedTo &&
  !bid.firstAssignedAt &&
  bid.status !== BID_STATUS.CLOSED &&
  // Bids saved before firstAssignedAt existed: their activity log tells if they were ever assigned.
  !(bid.log || []).some((l) => l.type === 'assign' && l.text !== 'Unassigned');

/**
 * Turnaround of a bid against the response target.
 * tone: ok / warn (past half the target) / late (past the target) / done (quote sent) / muted (closed without a quote).
 */
export const turnaround = (bid, now = Date.now()) => {
  const received = new Date(bid.receivedAt).getTime();
  if (bid.submittedAt) {
    return { label: `Quoted in ${formatDuration(new Date(bid.submittedAt).getTime() - received)}`, tone: 'done' };
  }
  if (bid.status !== BID_STATUS.IN_PROGRESS) return { label: 'Closed without quote', tone: 'muted' };
  const elapsed = now - received;
  const target = BID_TAT_HOURS * 3600000;
  if (elapsed >= target) return { label: `Overdue · open ${formatDuration(elapsed)}`, tone: 'late' };
  return { label: `Open ${formatDuration(elapsed)}`, tone: elapsed >= target / 2 ? 'warn' : 'ok' };
};

export const statusText = (status, reason) => (reason ? `${status} (${reason})` : status);

const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
export const isEmail = (value) => EMAIL_RE.test(String(value || '').trim());

// "a@x.com, b@y.com; c@z.com" -> ['a@x.com', 'b@y.com', 'c@z.com']
export const parseEmailList = (value) =>
  String(value || '')
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);

export const isSalesCc = (email) => String(email || '').trim().toLowerCase() === DEFAULT_SALES_CC.toLowerCase();

/**
 * DEFAULT_SALES_CC (the DataXing Sales DL) plus the `extra` addresses, each once (case-insensitive), leaving out
 * any address in `exclude`. The sales DL is copied on every bid: logged bids and every email sent from Bidding.
 */
export const withSalesCc = (extra = [], exclude = []) => {
  const seen = new Set(exclude.map((e) => e.toLowerCase()));
  const out = [];
  [DEFAULT_SALES_CC, ...extra].forEach((e) => {
    const key = e.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(e);
  });
  return out;
};

// CC of an outgoing Bidding email: the sales DL plus the extra addresses, leaving out any address already in To.
export const outgoingCc = (to, cc) => withSalesCc(parseEmailList(cc), parseEmailList(to));

export const emailListError = (value, { required = false } = {}) => {
  const list = parseEmailList(value);
  if (!list.length) return required ? 'Enter at least one email address.' : '';
  const bad = list.find((e) => !isEmail(e));
  return bad ? `"${bad}" is not a valid email address.` : '';
};

export const initials = (name) =>
  String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

export const formatBytes = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
