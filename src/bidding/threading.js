// Which bid an incoming email belongs to, and which bids a new request may duplicate.
//
// An email answering a bid's thread (a client reply, revised requirements) must land on that bid, never create a
// new one. It is matched, in this order, by: its In-Reply-To / References headers (ids of messages on a thread),
// the DXQ- / DXD- IDs in its subject, or the same subject (without Re: / Fwd:) from someone already on the thread
// or at the same company. A request that is not on any thread but looks like an opportunity that is already
// registered (same client or company, similar subject, recent) is a possible duplicate: the bid is created and
// flagged, so the team can merge it or keep it.
import { refsInSubject, subjectCore } from './quoteEmail';

const DAY = 24 * 60 * 60 * 1000;
// How far back a possible duplicate is looked for.
export const DUPLICATE_WINDOW_DAYS = 60;
// Subjects at least this similar (0–1, shared words) are a possible duplicate of the same client.
export const DUPLICATE_MIN_SCORE = 0.6;

const lower = (v) => String(v || '').trim().toLowerCase();
export const emailDomain = (email) => lower(email).split('@')[1] || '';

// Free mail domains say nothing about the company.
const PUBLIC_DOMAINS = new Set(['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'aol.com', 'proton.me']);
const companyDomain = (email) => {
  const d = emailDomain(email);
  return d && !PUBLIC_DOMAINS.has(d) ? d : '';
};

// The subject for comparing: without Re: / Fwd: and the "|| (DXQ-…)" suffix, lower case, single spaces.
export const subjectKey = (subject) => lower(subjectCore(subject)).replace(/\s+/g, ' ');

const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'request', 'quote', 'bid', 'rfq', 'pricing', 'feasibility', 'cpi', 'need', 'needed', 'study', 'new', 'please', 'quick', 'fwd', 're']);

// Significant words of a subject: N=300 and 18-35 style tokens are kept, short and filler words dropped.
export const subjectWords = (subject) =>
  new Set(
    subjectKey(subject)
      .replace(/[,()[\]:;|/–—-]+/g, ' ')
      .split(' ')
      .map((w) => w.replace(/[^a-z0-9=+%.]/g, ''))
      .filter((w) => w.length >= 3 && !STOP.has(w)),
  );

/** How alike two subjects are, 0–1: the share of the shorter one's words the other has too. */
export const subjectSimilarity = (a, b) => {
  const x = subjectWords(a);
  const y = subjectWords(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  x.forEach((w) => {
    if (y.has(w)) shared += 1;
  });
  return shared / Math.min(x.size, y.size);
};

// Addresses on a bid's thread (senders and recipients), lower case.
const threadAddresses = (bid) => new Set(bid.thread.flatMap((m) => [m.from.email, ...m.to, ...m.cc]).map(lower));

/**
 * The bid whose thread `email` ({ from, subject, inReplyTo?, references? }) answers, with how it was matched:
 * { bid, by: 'header' | 'reference' | 'subject' }, or null for a new request. `projectIdsOf(bid)` lists the DXD-
 * IDs of a bid's orders.
 */
export const threadMatch = (bids, email, projectIdsOf = () => []) => {
  const headerIds = [email.inReplyTo, ...(email.references || [])].filter(Boolean);
  if (headerIds.length) {
    const bid = bids.find((b) => b.thread.some((m) => headerIds.includes(m.id)));
    if (bid) return { bid, by: 'header' };
  }
  const refs = refsInSubject(email.subject);
  if (refs.length) {
    const bid = bids.find((b) => refs.includes(b.code) || projectIdsOf(b).some((id) => refs.includes(id)));
    if (bid) return { bid, by: 'reference' };
  }
  const key = subjectKey(email.subject);
  const sender = lower(email.from?.email);
  const domain = companyDomain(sender);
  if (key) {
    const candidates = bids
      .filter((b) => b.thread.some((m) => subjectKey(m.subject) === key))
      .filter((b) => threadAddresses(b).has(sender) || (domain && emailDomain(b.contactEmail) === domain))
      .sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));
    if (candidates.length) return { bid: candidates[0], by: 'subject' };
  }
  return null;
};

/**
 * Bids that `request` ({ client, contactEmail, subject, receivedAt? }) may duplicate: same client (or the same
 * company email domain), a similar subject, received in the last DUPLICATE_WINDOW_DAYS. Best matches first:
 * [{ bid, score, sameSubject, sameContact }]. `excludeId` leaves the request's own bid out.
 */
export const duplicateCandidates = (bids, request, { excludeId = null, now = Date.now() } = {}) => {
  const client = lower(request.client);
  const domain = companyDomain(request.contactEmail);
  const since = now - DUPLICATE_WINDOW_DAYS * DAY;
  const key = subjectKey(request.subject);
  if (!key) return [];
  return bids
    .filter((b) => b.id !== excludeId && new Date(b.receivedAt).getTime() >= since)
    .filter((b) => (client && lower(b.client) === client) || (domain && emailDomain(b.contactEmail) === domain))
    .map((b) => {
      const sameSubject = b.thread.some((m) => subjectKey(m.subject) === key);
      const score = sameSubject ? 1 : subjectSimilarity(request.subject, b.subject);
      return { bid: b, score, sameSubject, sameContact: lower(b.contactEmail) === lower(request.contactEmail) };
    })
    .filter((c) => c.score >= DUPLICATE_MIN_SCORE)
    .sort((a, b) => b.score - a.score || (a.bid.receivedAt < b.bid.receivedAt ? 1 : -1));
};

// Words that suggest a client email changes the requirements (new N, markets, LOI, targeting...).
const REVISION_RE = /\b(revis\w*|updat\w*|chang\w*|instead|add(ed|ing)?|increase\w*|decrease\w*|reduc\w*|widen\w*|extend\w*|new (target|spec|quota|market)s?|now (need|want|looking))\b/i;

/** Whether a client email on an existing thread looks like it revises the specs (a hint for Sales, never final). */
export const looksLikeRevision = (body) => REVISION_RE.test(String(body || ''));
