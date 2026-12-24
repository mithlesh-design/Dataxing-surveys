// Reply / Reply All / Forward drafts for a bid's email thread. Bodies are HTML (see quoteEmail.js).
import { uuid } from '../utils/ids';
import { BIDS_INBOX, BIDS_INBOX_NAME, isClosedBid } from './constants';
import { isSalesCc, outgoingCc } from './format';
import { buildEmailContent, buildQuoteSubject, forwardBodyHtml, normalizeHtml, paragraphs, quoteHtml, signatureHtml } from './quoteEmail';

// The client's latest message is the one being answered.
export const lastInbound = (bid) => bid.thread.slice().reverse().find((m) => m.direction === 'in') || bid.thread[0];

// Client replies carry `reply: true` and the names of the users who have opened them.
export const isUnreadReply = (message, who) => Boolean(message.reply) && !message.readBy.includes(who);

const SNIPPET_LENGTH = 140;

// The start of an email's text on one line, without its "Hi ...," line.
export const replySnippet = (body) => {
  const text = String(body || '').replace(/^\s*(hi|hello|dear)\b[^\n]*\n+/i, '').replace(/\s+/g, ' ').trim();
  return text.length > SNIPPET_LENGTH ? `${text.slice(0, SNIPPET_LENGTH).trimEnd()}…` : text;
};

const notInbox = (email) => email.toLowerCase() !== BIDS_INBOX.toLowerCase();

const replyAllCc = (m) => [...m.to, ...m.cc].filter(notInbox).filter((e) => e.toLowerCase() !== m.from.email.toLowerCase());

export const canReplyAll = (bid) => replyAllCc(lastInbound(bid)).length > 0;

export const COMPOSE_MODES = [
  { value: 'reply', label: 'Reply', icon: 'reply' },
  { value: 'replyAll', label: 'Reply All', icon: 'replyAll' },
  { value: 'forward', label: 'Forward', icon: 'forward' },
];

/**
 * A fresh draft for `mode`, signed by `sender` (the logged-in user). The subject is always
 * "Re: <original subject> || (DXQ-…)" (with the DXD once ordered), or "Fwd: <forwarded email's subject> || (DXQ-…)".
 * Replies are prefilled with the greeting, the quote from `specs` (when it can be quoted), the closing line and
 * the signature. A forward of `source` (default: the client's latest email) starts with an empty line for a note,
 * then the forwarded header and the original email as it looks in the thread.
 * `cc` holds only the extra addresses: DEFAULT_SALES_CC is always added on send. `initialBody` lets the workspace
 * tell if the draft was edited.
 */
export const buildReply = (mode, bid, sender, specs, source) => {
  const m = lastInbound(bid);
  if (mode === 'forward') {
    const original = source || m;
    const body = normalizeHtml(forwardBodyHtml(original));
    return {
      draftId: uuid(),
      mode,
      forwardOf: original.id,
      to: '',
      cc: '',
      subject: buildQuoteSubject(original.subject, bid, { forward: true }),
      body,
      initialBody: body,
    };
  }
  const signature = signatureHtml(sender, BIDS_INBOX_NAME, BIDS_INBOX);
  const firstName = m.from.name.split(/\s+/)[0];
  const quote = specs && !isClosedBid(bid) ? quoteHtml(specs) : '';
  const body = normalizeHtml(
    `${paragraphs(`Hi ${firstName},`, 'Thank you for sharing this opportunity.')}${quote}${paragraphs('Looking forward to working together on this project.')}${signature}`,
  );
  return {
    draftId: uuid(),
    mode,
    to: m.from.email,
    cc: mode === 'replyAll' ? replyAllCc(m).filter((e) => !isSalesCc(e)).join(', ') : '',
    subject: buildQuoteSubject(bid.subject, bid),
    body,
    initialBody: body,
  };
};

/**
 * A short email the system sends to the client for `bid` (with its thread and orders), signed by `sender`: "Hi <name>,",
 * the `lines` as paragraphs and the signature. It answers the client's latest email on the bid's thread, so its subject
 * carries the bid's IDs, and the sales DL is copied as on every Bidding email. Returns { to, cc, subject, html, text }.
 */
export const clientNoticeEmail = (bid, sender, lines) => {
  const client = lastInbound(bid);
  const firstName = client.from.name.split(/\s+/)[0] || client.from.name;
  const subject = buildQuoteSubject(bid.subject, bid);
  const content = buildEmailContent(`${paragraphs(`Hi ${firstName},`, ...lines)}${signatureHtml(sender, BIDS_INBOX_NAME, BIDS_INBOX)}`, subject);
  const to = [client.from.email];
  return { to, cc: outgoingCc(to.join(', '), ''), subject, html: content.html, text: content.text };
};

// Email telling the client we cannot go ahead with the bid, sent when it is marked Bid Lost / Rejected / Passed.
export const CLOSING_LINES = [
  'Thank you for sharing this opportunity with us. Unfortunately, we are unable to proceed with this request at this time.',
  'We appreciate your consideration and look forward to collaborating on future opportunities.',
];
export const closingEmail = (bid, sender) => clientNoticeEmail(bid, sender, CLOSING_LINES);

export const isReplyDirty = (reply) => Boolean(reply) && reply.body.trim() !== reply.initialBody.trim();
