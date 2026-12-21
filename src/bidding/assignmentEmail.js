// Email a PM gets when an order is assigned to them: everything needed to start without opening the tool.
import { countryName } from '../data/constants';
import { formatDateTime } from '../utils/format';
import { devicesLabel, segmentLabel } from './constants';
import { formatMoney } from './format';
import { orderTypeLabel } from './orders';
import { SPACER, buildEmailContent, cell, escapeHtml, para, row, table, textToHtml } from './quoteEmail';

const n = (v) => (Number.isFinite(v) ? v.toLocaleString('en-US') : '—');

const factsTable = (facts) => table(facts.map(([label, value]) => row([cell(escapeHtml(label), { kind: 'head' }), cell(textToHtml(value || '—'))])));

const scopeTable = (order) => {
  const head = ['Target Audience', 'Segment', 'Market', 'N', 'LOI', 'IR', 'Final CPI'];
  const lines = (order.scope || []).flatMap((g) =>
    g.markets.map((m) => [
      g.label || '—',
      segmentLabel(g.segments),
      countryName(m.code),
      n(m.n),
      Number.isFinite(g.loi) ? `${g.loi} min` : '—',
      Number.isFinite(g.ir) ? `${g.ir}%` : '—',
      Number.isFinite(m.cpi) ? formatMoney(m.cpi, order.currency) : '—',
    ]),
  );
  (order.additionalMarkets || []).forEach((m) =>
    lines.push([`${m.audience || 'All audiences'} (added later)`, '', countryName(m.code), n(m.n), '', '', Number.isFinite(m.cpi) ? formatMoney(m.cpi, order.currency) : '—']),
  );
  return table([row(head.map((h) => cell(h, { kind: 'head' }))), ...lines.map((l) => row(l.map((v) => cell(escapeHtml(v)))))]);
};

/** { to, subject, html, body } for `order` assigned to `pm` ({ name, email }) by `who`. */
export const assignmentEmail = (order, pm, who) => {
  const subject = `Project assigned to you: ${order.client} || (${order.bidCode} / ${order.projectId})`;
  const bodyHtml = [
    para(`Hi ${escapeHtml(pm.name.split(/\s+/)[0])},`),
    para(`<b>${escapeHtml(order.projectId)}</b> for <b>${escapeHtml(order.client)}</b> has been assigned to you by ${escapeHtml(who)}.`),
    factsTable([
      ['Project ID', order.projectId],
      ['Bid ID', order.bidCode],
      ['Client', order.client],
      ['Methodology', orderTypeLabel(order)],
      ['Devices', devicesLabel(order.devices)],
      ['Order raised', `${formatDateTime(order.receivedAt)} by ${order.raisedBy}`],
      ['PM Notes', order.notes],
      ['Documents', (order.documents || []).map((d) => `${d.name} (${d.type})`).join('\n')],
    ]),
    SPACER,
    scopeTable(order),
    SPACER,
    para('Open the order in the tool to create the project; it is prefilled from the details above.'),
    para('Best regards,<br>DataXing'),
  ].join('');
  const content = buildEmailContent(bodyHtml, subject);
  return { to: pm.email, subject, html: content.html, body: content.text };
};
