// Internal "New Order" mail to the PM team when an order is raised (Order Mail format of Template_DX):
// subject "<Internal>[New Order] - DXQ-…", then DXQ, DXD, client, N, CPI, expected revenue, IR, GM, LOI, markets,
// project type and special requirements (SR).
import { countryName } from '../data/constants';
import { PM_INBOX, specialLabel } from './constants';
import { formatMoney } from './format';
import { orderTypeLabel } from './orders';
import { buildEmailContent, escapeHtml, para } from './quoteEmail';

const list = (values) => [...new Set(values.filter((v) => v !== '' && v !== null && v !== undefined))];

// "15 min", or "Nurses: 15 min; Patients: 10 min" when the audiences differ.
const perAudience = (scope, key, suffix) => {
  const values = list(scope.map((g) => g[key]).filter(Number.isFinite));
  if (values.length <= 1) return values.length ? `${values[0]}${suffix}` : '—';
  return scope
    .filter((g) => Number.isFinite(g[key]))
    .map((g) => `${g.label || 'Audience'}: ${g[key]}${suffix}`)
    .join('; ');
};

/** The facts of the order mail, as [label, value] pairs. */
export const orderMailFacts = (order) => {
  const scope = order.scope || [];
  const markets = scope.flatMap((g) => g.markets || []);
  const totalN = markets.reduce((sum, m) => sum + (Number.isFinite(m.n) ? m.n : 0), 0);
  const cpis = list(markets.map((m) => (Number.isFinite(m.cpi) ? formatMoney(m.cpi, order.currency) : '')));
  const cpi = cpis.length <= 1 ? cpis[0] || '—' : markets.map((m) => `${m.code} ${formatMoney(m.cpi, order.currency)}`).join(', ');
  return [
    ['DXQ', order.bidCode],
    ['DXD', order.projectId],
    ['Client Name', order.client],
    ['N', totalN ? totalN.toLocaleString('en-US') : '—'],
    ['CPI', cpi],
    ['Expected Revenue', formatMoney(order.total || 0, order.currency)],
    ['IR', perAudience(scope, 'ir', '%')],
    ['GM', Number.isFinite(order.gm) ? `${order.gm}%` : '—'],
    ['LOI', perAudience(scope, 'loi', ' min')],
    ['Market', list(markets.map((m) => countryName(m.code))).join(', ') || '—'],
    ['Project Type', orderTypeLabel(order)],
    ['SR', specialLabel(order.special, order.specialOther) || 'None'],
  ];
};

/** { to, subject, html, body } of the new-order mail for `order`, raised by `who`. */
export const orderMail = (order, who) => {
  const subject = `<Internal>[New Order] - ${order.bidCode}`;
  const facts = orderMailFacts(order)
    .map(([label, value]) => `${label === 'SR' ? '<b>SR</b>' : escapeHtml(label)}: ${escapeHtml(value)}`)
    .join('<br>');
  const html = [
    para('Hi Team,'),
    para(`Please find the DXD number generated as per below details (order raised by ${escapeHtml(who)}):`),
    para(facts),
    para('The client documents and the full scope are on the order in the tool.'),
    para('Best regards,<br>DataXing Sales'),
  ].join('');
  const content = buildEmailContent(html, subject);
  return { to: PM_INBOX, subject, html: content.html, body: content.text };
};
