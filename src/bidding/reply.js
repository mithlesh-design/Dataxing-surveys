// Reply / Reply All / Forward drafts for a bid's email thread, and the emails the system sends to the client on the
// thread (acknowledgement, closing, follow-up). Bodies are HTML (see quoteEmail.js); the wording comes from the
// standard templates (templates.js).
import { uuid } from '../utils/ids';
import { BIDS_INBOX, BIDS_INBOX_NAME, isClosedBid } from './constants';
import { isSalesCc, outgoingCc } from './format';
import {
  buildEmailContent,
  buildQuoteSubject,
  escapeHtml,
  forwardBodyHtml,
  normalizeHtml,
  para,
  quoteHtml,
  signatureHtml,
  trailHtml,
} from './quoteEmail';
import { filledLines, followUpTemplateFor, reasonPhrase, standardTemplate, templateSections } from './templates';

// The client's latest message is the one being answered.
export const lastInbound = (bid) => bid.thread.slice().reverse().find((m) => m.direction === 'in') || bid.thread[0];

// "Rachel" for the client's latest email.
export const clientFirstName = (bid) => {
  const m = lastInbound(bid);
  return m ? m.from.name.split(/\s+/)[0] || m.from.name : '';
};

// Client replies carry `reply: true` and the names of the users who have opened them.
export const isUnreadReply = (message, who) => Boolean(message.reply) && !(message.readBy || []).includes(who);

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

/** The quote block for a reply to `bid`, in the Bid Template format with the client's first name. */
export const bidQuoteHtml = (specs, bid) => (specs && !isClosedBid(bid) ? quoteHtml(specs, { greetingName: clientFirstName(bid), values: { client: escapeHtml(bid.client), bidCode: escapeHtml(bid.code) } }) : '');

/**
 * A fresh draft for `mode`, signed by `sender` (the logged-in user). The subject is always
 * "Re: <original subject> || (DXQ-…)" (with the DXD once ordered), or "Fwd: <forwarded email's subject> || (DXQ-…)".
 * A reply keeps the email trail like a mail client: blank lines to write in, the signature, then every earlier email
 * of the thread (newest first). "Insert Quote from Specs" fills the blank lines with the Bid Template. A forward of
 * `source` (default: the client's latest email) starts with an empty line for a note, then the forwarded header and
 * the original email as it looks in the thread.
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
  const body = normalizeHtml(`${para('<br>')}${para('<br>')}${signature}${trailHtml(bid.thread)}`);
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

// What the templates' placeholders are filled with for `bid` (plain text; the builders escape it).
const noticeValues = (bid, extra = {}) => ({ client: bid.client, bidCode: bid.code, ...extra });

/**
 * An email the system sends to the client for `bid` (with its thread and orders), signed by `sender`: the greeting
 * ("Hi <first name>," or "Hi Team,"), the `lines` as paragraphs, the signature and the email trail. It answers the
 * client's latest email on the bid's thread, so its subject carries the bid's IDs, and the sales DL is copied as on
 * every Bidding email. Returns { to, cc, subject, html, text }.
 */
export const clientNoticeEmail = (bid, sender, lines, { greeting = 'client' } = {}) => {
  const client = lastInbound(bid);
  const hello = greeting === 'team' ? 'Hi Team,' : `Hi ${clientFirstName(bid)},`;
  const subject = buildQuoteSubject(bid.subject, bid);
  const body = [para(escapeHtml(hello)), ...lines.map((l) => para(escapeHtml(l))), signatureHtml(sender, BIDS_INBOX_NAME, BIDS_INBOX), trailHtml(bid.thread)].join('');
  const content = buildEmailContent(body, subject);
  const to = [client.from.email];
  return { to, cc: outgoingCc(to.join(', '), ''), subject, html: content.html, text: content.text };
};

/**
 * A client email from template `key` with its placeholders filled from `values`. `sections` ({ body: lines }) is the
 * wording edited for this one email; the saved template is used otherwise.
 */
export const templateEmail = (bid, sender, key, values = {}, sections) => {
  const t = sections || templateSections(key);
  const lines = filledLines(t.body, noticeValues(bid, values));
  return clientNoticeEmail(bid, sender, lines, { greeting: standardTemplate(key)?.greeting });
};

/**
 * Email telling the client we cannot go ahead with the bid (the Lost / Pass template), sent when it is marked
 * Bid Lost / Rejected / Passed. `phrase` completes "...due to <phrase>"; by default it comes from the reason.
 */
export const closingEmail = (bid, sender, { reason = '', phrase, sections } = {}) =>
  templateEmail(bid, sender, 'closing', { reason: String(phrase ?? reasonPhrase(reason)).trim() || 'our current capacity' }, sections);

/** Follow-up on a quote awaiting feedback: Follow-up 1 the first time, Follow-up 2 after that (or `key`). */
export const followUpEmail = (bid, sender, { key, sections } = {}) =>
  templateEmail(bid, sender, key || followUpTemplateFor((bid.followUps || []).length), {}, sections);

export const isReplyDirty = (reply) => Boolean(reply) && reply.body.trim() !== reply.initialBody.trim();
