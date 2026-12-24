// Acknowledgement emails: a short reply telling the client their request is being reviewed and when they will
// hear back. The same builder makes the preview in the Acknowledge dialog, the email the API sends and the copy
// kept in the bid's acknowledgement history.
import { BID_STATUS } from './constants';
import { formatDuration } from './format';
import { clientNoticeEmail } from './reply';

export const ACK_UNITS = [
  { value: 'minutes', one: 'minute', many: 'minutes', minutes: 1 },
  { value: 'hours', one: 'hour', many: 'hours', minutes: 60 },
  { value: 'days', one: 'day', many: 'days', minutes: 24 * 60 },
];
// Quick picks in the Acknowledge dialog; "Custom" asks for an amount and a unit.
export const ACK_PRESETS = [
  { value: '1h', amount: 1, unit: 'hours' },
  { value: '2h', amount: 2, unit: 'hours' },
  { value: '4h', amount: 4, unit: 'hours' },
  { value: '24h', amount: 24, unit: 'hours' },
];
export const ACK_CUSTOM = 'custom';
export const DEFAULT_ACK_PRESET = '2h';
export const MIN_ACK_MINUTES = 15;
export const MAX_ACK_MINUTES = 7 * 24 * 60;

const unitOf = (value) => ACK_UNITS.find((u) => u.value === value);

// "1 hour", "2 hours", "30 minutes"
export const durationLabel = (amount, unit) => {
  const u = unitOf(unit);
  return u ? `${amount} ${Number(amount) === 1 ? u.one : u.many}` : '';
};

/**
 * The committed response time for `amount` of `unit` ("2", "hours"): { amount, unit, minutes, label },
 * or { error } when it is not a whole number between MIN_ACK_MINUTES and MAX_ACK_MINUTES.
 */
export const ackDuration = (amount, unit) => {
  const u = unitOf(unit);
  if (!u) return { error: 'Choose minutes, hours or days.' };
  const raw = String(amount ?? '').trim();
  if (!raw) return { error: 'Enter the response time.' };
  if (!/^\d+$/.test(raw) || Number(raw) < 1) return { error: 'Enter the response time as a whole number.' };
  const value = Number(raw);
  const minutes = value * u.minutes;
  if (minutes < MIN_ACK_MINUTES) return { error: `The response time must be at least ${MIN_ACK_MINUTES} minutes.` };
  if (minutes > MAX_ACK_MINUTES) return { error: 'The response time can be at most 7 days.' };
  return { amount: value, unit: u.value, minutes, label: durationLabel(value, u.value) };
};

// A bid can be acknowledged until its quote is sent: while it is In Progress.
export const canAcknowledge = (bid) => bid.status === BID_STATUS.IN_PROGRESS && !bid.submittedAt;

// Every acknowledgement sent for the bid, oldest first (bids saved before this feature have none).
export const acknowledgementsOf = (bid) => bid.acknowledgements || [];
export const latestAck = (bid) => acknowledgementsOf(bid).slice(-1)[0] || null;

// The line of the email that commits to the response time. A second acknowledgement thanks the client for waiting.
export const ackSentence = (label, followUp = false) =>
  followUp
    ? `Thank you for your patience. Our team is still reviewing the requirements and will get back to you with an update within the next ${label}.`
    : `Thank you for sharing your request. Our team is currently reviewing the requirements and will get back to you with an update within the next ${label}.`;

/**
 * The acknowledgement for `bid` (with its thread and orders) signed by `sender`, committing to `duration`
 * (from ackDuration), on the bid's thread (see reply.clientNoticeEmail). Returns { to, cc, subject, html, text }.
 */
export const acknowledgementEmail = (bid, sender, duration) =>
  clientNoticeEmail(bid, sender, [ackSentence(duration.label, acknowledgementsOf(bid).length > 0)]);

/**
 * Where the latest commitment stands, for the badges: null when the bid was never acknowledged.
 * open: the quote is not sent yet; tone ok / warn (past half the committed time) / late (past it) / done.
 */
export const ackProgress = (bid, now = Date.now()) => {
  const ack = latestAck(bid);
  if (!ack) return null;
  const due = new Date(ack.dueAt).getTime();
  if (bid.submittedAt) {
    const late = new Date(bid.submittedAt).getTime() - due;
    return { ack, open: false, tone: 'done', label: late > 0 ? `Quote sent ${formatDuration(late)} after the committed time` : 'Quote sent within the committed time' };
  }
  if (bid.status !== BID_STATUS.IN_PROGRESS) return { ack, open: false, tone: 'muted', label: 'Closed' };
  const left = due - now;
  if (left <= 0) return { ack, open: true, tone: 'late', label: `Update overdue by ${formatDuration(-left)}` };
  return { ack, open: true, tone: left <= (ack.minutes * 60000) / 2 ? 'warn' : 'ok', label: `Update due in ${formatDuration(left)}` };
};
