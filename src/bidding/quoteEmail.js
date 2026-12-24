// Quote emails to clients: the subject format, the HTML quote block built from the specs, and the HTML
// document / plain-text pair that is sent and stored.
//
// Email HTML rules (Gmail, Outlook desktop / web, Apple Mail, mobile): tables for layout only, every style
// inline, plus bgcolor / border / cellpadding / cellspacing / width attributes for Outlook. All spec and client
// text is HTML-escaped before it is inserted.
import DOMPurify from 'dompurify';
import { countryName } from '../data/constants';
import { formatDateTime } from '../utils/format';
import { devicesQuote, segmentLabel } from './constants';
import { currencyCode, currencyErrors, exchangeRate } from './currency';
import { formatMoney, signedMoney } from './format';
import { specsInCurrency } from './raiseOrder';
import { quotedServices, scopeRows } from './specs';

// ---------- subject ----------

const PREFIX_RE = /^\s*(?:(?:re|fwd?)\s*:\s*)+/i;
const SUFFIX_RE = /\s*\|\|\s*\(\s*DX[QD]-[^)]*\)\s*$/i;

// The reference shown in subjects: the bid's DXQ- code, plus the DXD- project IDs once orders are raised
// ("DXQ-48213 / DXD-7192"). Client replies are linked back to the bid by it.
export const quoteRef = (bid) => [bid.code, ...(bid.orders || []).map((o) => o.projectId)].join(' / ');

// The DXQ- / DXD- IDs mentioned in a subject, upper-cased.
export const refsInSubject = (subject) => (String(subject ?? '').match(/DX[QD]-\d+/gi) || []).map((r) => r.toUpperCase());

// The subject without "Re:" / "Fwd:" prefixes (repeated ones too) and without the trailing "|| (DXQ-… / DXD-…)".
export const subjectCore = (subject) => {
  let s = String(subject ?? '').trim();
  let prev;
  do {
    prev = s;
    s = s.replace(SUFFIX_RE, '').replace(PREFIX_RE, '').trim();
  } while (s !== prev);
  return s;
};

/**
 * "Re: <subject> || (DXQ-12345)", or "Fwd: …" for a forward. Idempotent: existing prefixes and an existing
 * reference are replaced, never repeated. Returns '' when nothing is left of the subject.
 */
export const buildQuoteSubject = (subject, bid, { forward = false } = {}) => {
  const core = subjectCore(subject);
  return core ? `${forward ? 'Fwd:' : 'Re:'} ${core} || (${quoteRef(bid)})` : '';
};

// ---------- HTML building blocks ----------

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const FONT = 'font-family:Calibri, Arial, sans-serif;font-size:14px;line-height:1.4;color:#000000;';
const P_STYLE = `margin:0 0 16px 0;${FONT}`;
const HEAD_BG = '#FCE4D6';
const TOTAL_BG = '#767171';

export const para = (html, extra = '') => `<p style="${P_STYLE}${extra}">${html}</p>`;
// 16px gap between tables (Outlook ignores table margins).
export const SPACER = '<p style="margin:0;font-size:16px;line-height:16px;mso-line-height-rule:exactly;">&nbsp;</p>';

// One table cell. kind: 'head' (peach, bold), 'total' (dark grey, white bold) or a plain white cell. `nowrap`
// keeps an amount or a short value such as "N=150" on one line.
export const cell = (html, { kind, colspan = 1, rowspan = 1, nowrap = false } = {}) => {
  const tag = kind === 'head' ? 'th' : 'td';
  const bg = kind === 'head' ? HEAD_BG : kind === 'total' ? TOTAL_BG : '#FFFFFF';
  const weight = kind === 'head' ? 'font-weight:bold;' : kind === 'total' ? 'font-weight:bold;color:#FFFFFF;' : '';
  const span = `${colspan > 1 ? ` colspan="${colspan}"` : ''}${rowspan > 1 ? ` rowspan="${rowspan}"` : ''}`;
  const style = `border:1px solid #000000;padding:6px 8px;text-align:center;vertical-align:middle;${nowrap ? 'white-space:nowrap;' : ''}${FONT}background-color:${bg};${weight}`;
  return `<${tag}${span} align="center" valign="middle" bgcolor="${bg}" style="${style}">${html === '' ? '&nbsp;' : html}</${tag}>`;
};

export const row = (cells) => `<tr>${cells.join('')}</tr>`;

export const table = (rows) =>
  `<table width="760" border="1" cellpadding="6" cellspacing="0" bgcolor="#FFFFFF" style="width:100%;max-width:760px;border-collapse:collapse;border:1px solid #000000;${FONT}">${rows.join('')}</table>`;

// ---------- quote model ----------

const count = (n) => `N=${Number.isFinite(n) ? n.toLocaleString('en-US') : '—'}`;

const joinList = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

// "5–7" -> "5–7 Days" in the table and "5–7 days" in the notes; text that already says "day" is kept.
const fieldworkLabel = (raw, word) => {
  const t = String(raw ?? '').trim();
  if (!t) return '';
  return /day/i.test(t) ? t : `${t} ${word}`;
};

/**
 * Everything the quote shows, from the specs, for one compact table. Target groups are quoted when at least one
 * market has N and CPI; each such market is one row, under its target group. The group's own values (name, segment,
 * IR, LOI, FW Days: `perGroup` columns) are given once per group and merged down its rows, so nothing is repeated
 * and there is no separate audience table. The group's name is a column only when there are several groups (one
 * group is named in the targeting line). Columns unticked in the matrix are left out. Amounts are in the currency
 * chosen on the Specs tab, converted from USD at its exchange rate.
 * Returns null when nothing can be quoted.
 */
export const quoteModel = (usdSpecs) => {
  const currency = currencyCode(usdSpecs);
  if (!currency || !Number.isFinite(exchangeRate(usdSpecs))) return null;
  const specs = specsInCurrency(usdSpecs);
  const inc = specs.include || {};
  const scope = scopeRows(specs)
    .map((g, i) => ({ ...g, name: g.label || `Target group ${i + 1}` }))
    .filter((g) => g.markets.some((m) => m.total > 0));
  if (!scope.length) return null;
  const multi = scope.length > 1;
  const fwDays = fieldworkLabel(specs.fieldworkDays, 'Days');
  const showIr = inc.ir !== false;
  const showLoi = inc.loi !== false;

  const columns = [
    multi && { key: 'group', label: 'Target Group', perGroup: true },
    { key: 'segment', label: 'Segment', perGroup: true },
    showIr && { key: 'ir', label: 'IR', perGroup: true },
    showLoi && { key: 'loi', label: 'LOI', perGroup: true },
    inc.market !== false && { key: 'country', label: 'Country' },
    inc.n !== false && { key: 'n', label: 'Feasibility' },
    inc.cpi !== false && { key: 'cpi', label: 'CPI' },
    { key: 'total', label: 'Total Cost' },
    fwDays && { key: 'fw', label: 'FW Days', perGroup: true },
  ].filter(Boolean);

  const groups = scope.map((g) => {
    const lines = g.markets.filter((m) => m.total > 0).map((m) => ({ type: 'market', country: countryName(m.code), n: m.n, cpi: m.cpi, total: m.total }));
    if (g.overallN && g.markets.length > 1 && inc.n !== false) lines.push({ type: 'overall', n: g.overallN, total: g.subtotal });
    return {
      name: g.name,
      segment: segmentLabel(g.segments),
      ir: g.ir,
      loi: g.loi,
      lines,
      adjustments: g.adjustments.map((a) => ({ label: multi ? `${g.name}: ${a.label}` : a.label, amount: a.amount })),
    };
  });
  const notes = scope.flatMap((g) => g.notes.filter((n) => n.include).map((n) => `${multi ? `${g.name}: ` : ''}${n.label}: ${n.value}`));

  const services = quotedServices(specs);
  const timelines = services.map((s) => s.timeline);
  const sample = scope.reduce((sum, g) => sum + g.total, 0);
  const servicesSum = services.reduce((sum, s) => sum + s.cost, 0);

  return {
    currency,
    description: joinList(scope.map((g) => g.name)),
    showIr,
    showLoi,
    columns,
    fwDays,
    fieldwork: fieldworkLabel(specs.fieldworkDays, 'days'),
    deviceLine: devicesQuote(specs.devices),
    groups,
    notes,
    sampleTotal: sample,
    services,
    showTimelines: timelines.some(Boolean),
    // One timeline for every service is shown once, merged down the column.
    sharedTimeline: services.length > 1 && timelines[0] && timelines.every((t) => t === timelines[0]) ? timelines[0] : '',
    servicesTotal: servicesSum,
    grandTotal: sample + servicesSum,
  };
};

// The targeting line and the line that introduces the table, in one paragraph. IR and LOI are in the table.
const introLines = (q) => {
  const held = [q.showIr && 'IR', q.showLoi && 'LOI'].filter(Boolean);
  const assuming = held.length ? `, assuming the ${held.join(' and ')} shown below ${held.length > 1 ? 'hold' : 'holds'}` : '';
  return [
    `As per the shared requirements, our targeting approach would be ${escapeHtml(q.description)}${assuming}.`,
    'Kindly refer below our estimates as per your kind consideration:-',
  ].join('<br>');
};

// Label cells span the columns before "Total Cost"; amounts span "Total Cost" and the columns after it.
const splitSpans = (columns) => {
  const left = Math.max(1, columns.findIndex((c) => c.key === 'total'));
  return { left, right: Math.max(1, columns.length - left) };
};

/**
 * The quote table: one row per market, the target group's values merged down its rows, the overall N of a group
 * that has one, its fees and discounts, the Total and the notes.
 */
const quoteTable = (q) => {
  const { left, right } = splitSpans(q.columns);
  // An overall N is labelled in the Country column, or with its N when there is no Country column.
  const labelInCountry = q.columns.some((c) => c.key === 'country');
  const groupValue = {
    group: (g) => escapeHtml(g.name),
    segment: (g) => escapeHtml(g.segment),
    ir: (g) => (Number.isFinite(g.ir) ? `${g.ir}%` : '—'),
    loi: (g) => (Number.isFinite(g.loi) ? `${g.loi} mins` : '—'),
    fw: () => escapeHtml(q.fwDays),
  };
  const lineValue = {
    country: (l) => (l.type === 'overall' ? '<b>Overall</b>' : escapeHtml(l.country)),
    n: (l) => {
      if (l.type !== 'overall') return count(l.n);
      return `<b>${labelInCountry ? '' : 'Overall '}${count(l.n)}</b>`;
    },
    cpi: (l) => (l.type === 'overall' ? '' : escapeHtml(formatMoney(l.cpi, q.currency))),
    total: (l) => escapeHtml(formatMoney(l.total, q.currency)),
  };
  const short = new Set(['ir', 'loi', 'n', 'cpi', 'total', 'fw']);
  const rows = [row(q.columns.map((c) => cell(escapeHtml(c.label), { kind: 'head', nowrap: true })))];
  q.groups.forEach((g) => {
    g.lines.forEach((l, i) => {
      const cells = q.columns
        .filter((c) => !c.perGroup || i === 0)
        .map((c) =>
          c.perGroup
            ? cell(groupValue[c.key](g), { rowspan: g.lines.length, nowrap: short.has(c.key) })
            : cell(lineValue[c.key](l), { nowrap: short.has(c.key) }),
        );
      rows.push(row(cells));
    });
    g.adjustments.forEach((a) =>
      rows.push(row([cell(escapeHtml(a.label), { colspan: left }), cell(escapeHtml(signedMoney(a.amount, q.currency)), { colspan: right, nowrap: true })])),
    );
  });
  rows.push(row([cell('Total', { kind: 'total', colspan: left }), cell(escapeHtml(formatMoney(q.sampleTotal, q.currency)), { kind: 'total', colspan: right, nowrap: true })]));
  q.notes.forEach((n) => rows.push(row([cell(escapeHtml(n), { colspan: q.columns.length })])));
  return table(rows);
};

const servicesTable = (q) => {
  const width = q.showTimelines ? 4 : 3;
  const amountSpan = width - 2;
  const head = ['S.no', 'Details', `Cost (${q.currency})`, ...(q.showTimelines ? ['Timelines'] : [])];
  const rows = [row(head.map((h) => cell(escapeHtml(h), { kind: 'head' })))];
  q.services.forEach((s, i) => {
    const cells = [cell(String(i + 1)), cell(escapeHtml(s.name)), cell(escapeHtml(formatMoney(s.cost, q.currency)))];
    if (q.showTimelines) {
      if (!q.sharedTimeline) cells.push(cell(escapeHtml(s.timeline)));
      else if (i === 0) cells.push(cell(escapeHtml(q.sharedTimeline), { rowspan: q.services.length }));
    }
    rows.push(row(cells));
  });
  rows.push(row([cell('Total', { kind: 'total', colspan: 2 }), cell(escapeHtml(formatMoney(q.servicesTotal, q.currency)), { kind: 'total', colspan: amountSpan })]));
  q.services.filter((s) => s.note).forEach((s) => rows.push(row([cell(escapeHtml(s.note), { colspan: width })])));
  rows.push(
    row([
      cell(escapeHtml(`Grand Total (${q.currency})`), { kind: 'total', colspan: 2 }),
      cell(escapeHtml(formatMoney(q.grandTotal, q.currency)), { kind: 'total', colspan: amountSpan }),
    ]),
  );
  return table(rows);
};

const notesBlock = (q) =>
  para(
    [
      `**${escapeHtml(q.deviceLine)}**`,
      'In case there is any change in IR or LOI, we would need to revise the cost accordingly.',
      `Survey would be administered in English/native language.${q.fieldwork ? ` Also, we would need around ${escapeHtml(q.fieldwork)} in field.` : ''}`,
      'Please feel free to get back to us in case of any concern, happy to assist.',
    ].join('<br>'),
    'font-style:italic;',
  );

// Why there is no quote for the specs (quoteHtml gave ''), for the warning shown instead. `where` names the tab.
export const noQuoteMessage = (specs, where = '') =>
  Object.keys(currencyErrors(specs)).length
    ? `Choose the currency and enter its exchange rate${where} first.`
    : `Select a market and enter its N, plus LOI and IR (or a manual CPI), for at least one target group${where} first.`;

// Marks the quote block inside the editor, so inserting the quote again replaces it. Removed before sending.
export const QUOTE_ATTR = 'data-dx-quote';

/**
 * The HTML quote block: the targeting and estimates lines, one quote table (target groups with their segment, IR
 * and LOI, markets, N, CPI and costs), the additional services table (only when the bid has services) and the
 * notes. Returns '' when nothing can be quoted.
 */
export const quoteHtml = (specs) => {
  const q = quoteModel(specs);
  if (!q) return '';
  const parts = [para(introLines(q), 'font-style:italic;'), quoteTable(q), SPACER];
  if (q.services.length) parts.push(servicesTable(q), SPACER);
  parts.push(notesBlock(q));
  return `<div ${QUOTE_ATTR}="1">${parts.join('')}</div>`;
};

// ---------- compose templates ----------

export const textToHtml = (text) => escapeHtml(text).replace(/\r?\n/g, '<br>');

export const paragraphs = (...texts) => texts.map((t) => para(textToHtml(t))).join('');

export const signatureHtml = (sender, inboxName, inbox) => para(`Best regards,<br>${escapeHtml(sender)}<br>${escapeHtml(`${inboxName} | ${inbox}`)}`);

// ---------- placing the quote in a body ----------

const BLOCK_TAGS = new Set(['P', 'DIV', 'TABLE', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

// Marks the forwarded part of a forward (header + original email) in the editor. Removed before sending.
export const FORWARD_ATTR = 'data-dx-forward';

// Where a quote goes when there is no cursor: above a forwarded email, else above the closing line / sign-off,
// else at the end.
export const defaultQuoteAnchor = (root) =>
  root.querySelector(`[${FORWARD_ATTR}]`) ||
  [...root.children].find((el) => /^(looking forward|best regards)/i.test(el.textContent.trim())) ||
  null;

export const htmlFragment = (html) => {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  return tpl.content;
};

/** Puts `quote` into `bodyHtml`: replaces the existing quote block, or goes above the sign-off. */
export const placeQuote = (bodyHtml, quote) => {
  const tpl = document.createElement('template');
  tpl.innerHTML = bodyHtml;
  const root = tpl.content;
  const existing = root.querySelector(`[${QUOTE_ATTR}]`);
  const frag = htmlFragment(quote);
  if (existing) existing.replaceWith(frag);
  else {
    const anchor = defaultQuoteAnchor(root);
    if (anchor) anchor.before(frag);
    else root.append(frag);
  }
  return tpl.innerHTML;
};

// Browser-normalised HTML, so a template compares equal to what the editor reports before any edit.
export const normalizeHtml = (html) => {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  return tpl.innerHTML;
};

// ---------- sanitising, sending, text fallback ----------

const SANITIZE = {
  FORBID_TAGS: ['style', 'script', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'link', 'meta'],
  ADD_ATTR: ['bgcolor', 'cellpadding', 'cellspacing', 'border', 'align', 'valign', 'width', 'height', 'rowspan', 'colspan'],
};

// Safe HTML to show (or send): for a whole document, the contents of its <body>.
export const sanitizeEmailHtml = (html) => DOMPurify.sanitize(String(html ?? ''), SANITIZE);

/**
 * The editor's HTML made ready to send: sanitised, quote marker removed, stray <div>s turned into paragraphs
 * and every paragraph / list given the email font inline (the editor may add unstyled ones).
 */
export const finalizeBodyHtml = (bodyHtml) => {
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitizeEmailHtml(bodyHtml);
  const root = tpl.content;
  root.querySelectorAll(`[${QUOTE_ATTR}], [${FORWARD_ATTR}]`).forEach((el) => el.replaceWith(...el.childNodes));
  [...root.querySelectorAll('div')].reverse().forEach((div) => {
    if ([...div.children].some((c) => BLOCK_TAGS.has(c.tagName))) {
      div.replaceWith(...div.childNodes);
      return;
    }
    const p = document.createElement('p');
    p.append(...div.childNodes);
    div.replaceWith(p);
  });
  root.querySelectorAll('p, ul, ol, li').forEach((el) => {
    const style = el.getAttribute('style') || '';
    if (/font-family/i.test(style)) return;
    el.setAttribute('style', `${el.tagName === 'P' ? P_STYLE : FONT}${style}`);
  });
  return tpl.innerHTML;
};

// The full HTML document that is sent (the client's view of the email).
export const emailDocument = (bodyHtml, subject) =>
  '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">' +
  `<title>${escapeHtml(subject)}</title></head><body style="margin:0;padding:0;background-color:#FFFFFF;">` +
  '<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="width:100%;border-collapse:collapse;">' +
  `<tr><td align="left" valign="top" style="padding:16px;${FONT}">${bodyHtml}</td></tr></table></body></html>`;

const BREAK_BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE']);

const cellText = (el) => el.textContent.replace(/\s+/g, ' ').trim();

// A table as "cell | cell" lines. A cell merged down several rows is repeated on each of them, so every line
// reads on its own (a target group's segment, IR and LOI on each of its markets).
const tableText = (tableEl) => {
  const carried = []; // by column: { text, rows: rows still to fill, span: columns it covers }
  return [...tableEl.rows]
    .map((r) => {
      const out = [];
      let col = 0;
      const fillCarried = () => {
        while (carried[col] && carried[col].rows > 0) {
          const c = carried[col];
          out.push(c.text);
          c.rows -= 1;
          col += c.span;
        }
      };
      [...r.cells].forEach((c) => {
        fillCarried();
        const span = c.colSpan || 1;
        out.push(cellText(c));
        if ((c.rowSpan || 1) > 1) carried[col] = { text: cellText(c), rows: c.rowSpan - 1, span };
        col += span;
      });
      fillCarried();
      return out.join(' | ');
    })
    .join('\n');
};

const nodeText = (node) => {
  let s = '';
  node.childNodes.forEach((c) => {
    if (c.nodeType === 3) s += c.nodeValue.replace(/\s+/g, ' ');
    if (c.nodeType !== 1) return;
    if (c.tagName === 'BR') s += '\n';
    else if (c.tagName === 'TABLE') s += `\n${tableText(c)}\n\n`;
    else if (c.tagName === 'UL' || c.tagName === 'OL')
      s += `\n${[...c.children].map((li, i) => `${c.tagName === 'OL' ? `${i + 1}.` : '-'} ${nodeText(li).trim()}`).join('\n')}\n\n`;
    else if (BREAK_BLOCKS.has(c.tagName)) s += `\n${nodeText(c).trim()}\n\n`;
    else s += nodeText(c);
  });
  return s;
};

/** Plain-text version of an email body: paragraphs, line breaks and tables as "cell | cell" rows. */
export const htmlToText = (html) => {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html ?? '');
  return nodeText(tpl.content)
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

// ---------- forwarding ----------

/**
 * The body of a thread email as editable HTML: a sent HTML email keeps its tables, colours and merged cells
 * (sanitised, without the outer page wrapper); a plain-text email gets its line breaks as <br>.
 */
export const emailBodyHtml = (message) => {
  if (!message.html) return para(textToHtml(message.body));
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitizeEmailHtml(message.html);
  const kids = [...tpl.content.children];
  const wrapper = kids.length === 1 && kids[0].matches('table[role="presentation"]') ? kids[0].querySelector('td') : null;
  return wrapper ? wrapper.innerHTML : tpl.innerHTML;
};

/** Forward body: an empty line for a note, the forwarded-message header, then the original email. */
export const forwardBodyHtml = (message) => {
  const header = [
    '---------- Forwarded message ----------',
    `From: ${message.from.name ? `${message.from.name} <${message.from.email}>` : message.from.email}`,
    `Date: ${formatDateTime(message.at)}`,
    `Subject: ${message.subject}`,
    `To: ${message.to.join(', ')}`,
    ...(message.cc.length ? [`Cc: ${message.cc.join(', ')}`] : []),
  ].join('\n');
  return `${para('<br>')}<div ${FORWARD_ATTR}="1">${para(textToHtml(header))}${emailBodyHtml(message)}</div>`;
};

/** What is sent and stored: the HTML document and its plain-text fallback, with the same content. */
export const buildEmailContent = (bodyHtml, subject) => {
  const body = finalizeBodyHtml(bodyHtml);
  return { html: emailDocument(body, subject), text: htmlToText(body) };
};
