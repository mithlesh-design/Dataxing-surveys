// Reply / Reply All / Forward drafts for a bid's email thread.
import { formatDateTime } from '../utils/format';
import { BIDS_INBOX, BIDS_INBOX_NAME } from './constants';

const SIGN_OFF = 'Best regards,';

// The client's latest message is the one being answered.
export const lastInbound = (bid) => bid.thread.slice().reverse().find((m) => m.direction === 'in') || bid.thread[0];

const withPrefix = (prefix, subject) => (subject.toLowerCase().startsWith(prefix.toLowerCase()) ? subject : `${prefix} ${subject}`);
const notInbox = (email) => email.toLowerCase() !== BIDS_INBOX.toLowerCase();

const replyAllCc = (m) => [...m.to, ...m.cc].filter(notInbox).filter((e) => e.toLowerCase() !== m.from.email.toLowerCase());

export const canReplyAll = (bid) => replyAllCc(lastInbound(bid)).length > 0;

export const COMPOSE_MODES = [
  { value: 'reply', label: 'Reply', icon: 'reply' },
  { value: 'replyAll', label: 'Reply All', icon: 'replyAll' },
  { value: 'forward', label: 'Forward', icon: 'forward' },
];

// A fresh draft for `mode`, signed by `sender`. `initialBody` lets the workspace tell if it was edited.
export const buildReply = (mode, bid, sender) => {
  const m = lastInbound(bid);
  const signature = `${SIGN_OFF}\n${sender}\n${BIDS_INBOX_NAME} | ${BIDS_INBOX}`;
  if (mode === 'forward') {
    const forwarded = [
      '---------- Forwarded message ----------',
      `From: ${m.from.name} <${m.from.email}>`,
      `Date: ${formatDateTime(m.at)}`,
      `Subject: ${m.subject}`,
      `To: ${m.to.join(', ')}`,
      ...(m.cc.length ? [`CC: ${m.cc.join(', ')}`] : []),
      '',
      m.body,
    ].join('\n');
    const body = `Hi,\n\nPlease see the bid request from ${bid.client} below.\n\n${signature}\n\n${forwarded}`;
    return { mode, to: '', cc: '', subject: withPrefix('Fwd:', m.subject), body, initialBody: body };
  }
  const firstName = m.from.name.split(/\s+/)[0];
  const body = `Hi ${firstName},\n\nThank you for sharing this opportunity.\n\n${signature}`;
  return {
    mode,
    to: m.from.email,
    cc: mode === 'replyAll' ? replyAllCc(m).join(', ') : '',
    subject: withPrefix('Re:', m.subject),
    body,
    initialBody: body,
  };
};

export const isReplyDirty = (reply) => Boolean(reply) && reply.body.trim() !== reply.initialBody.trim();

/**
 * Inserts `quote` at `caret` (or, when the caret is unknown, just above the sign-off) with blank lines around it.
 * Returns the new body and the caret position after the quote.
 */
export const insertQuote = (body, quote, caret) => {
  let at = caret;
  if (at === null || at === undefined || at < 0 || at > body.length) {
    const sign = body.indexOf(SIGN_OFF);
    at = sign >= 0 ? sign : body.length;
  }
  const before = body.slice(0, at);
  const after = body.slice(at);
  const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const head = `${before}${lead}${quote}`;
  return { body: `${head}${trail}${after}`, caret: head.length };
};
