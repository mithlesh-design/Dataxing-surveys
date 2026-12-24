import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { countryName } from '../../data/constants';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { saveFile } from '../api/fileStore';
import { BASE_CURRENCY, BID_STATUS, MIN_ORDER_VALUE_USD, ORDER_CURRENCIES, ORDER_TYPE_OTHERS, ORDER_TYPES, PM_INBOX, UNASSIGNED, specialLabel } from '../constants';
import { formatBytes } from '../format';
import { rateLabel } from '../currency';
import { currencyPrefix, formatMoney, formatUsd, signedMoney } from '../format';
import {
  belowMinimum,
  blankOrderForm,
  canRaiseAtValue,
  isPriced,
  lineKey,
  orderCurrency,
  orderForm,
  orderLines,
  orderPricing,
  orderRate,
  usdInCurrency,
  validateOrderForm,
} from '../raiseOrder';
import { scopeRows } from '../specs';
import { orderPath } from '../../orders/paths';
import AutoTextarea from './AutoTextarea';
import OrderApproval from './OrderApproval';
import OrderDocuments from './OrderDocuments';

// "INR (₹) · 1 USD = 85 INR", or "USD ($)" for the bid's own currency.
const currencyText = (code, form) => {
  const label = ORDER_CURRENCIES.find((c) => c.code === code)?.label || code || '—';
  return code === BASE_CURRENCY || !code ? label : `${label} · ${rateLabel(form)}`;
};

// Files the client sent on the bid's thread: they go to the PM with the order automatically (point 2).
const clientFiles = (bid) => {
  const seen = new Set();
  return bid.thread
    .filter((m) => m.direction === 'in')
    .flatMap((m) => (m.attachments || []).map((a) => ({ ...a, from: m.from.name || m.from.email, at: m.at })))
    .filter((a) => {
      const key = `${a.name}|${a.size}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

// A new order form: the methodology starts from the bid's Study Type.
const startForm = (bid) => ({ ...blankOrderForm(), orderType: bid.studyType || '', methodology: bid.studyTypeOther || '' });

/**
 * Raise Order (Project tab): methodology (from the Study Type), final N and CPI per market, the order value they give,
 * the expected GM, the minimum order value approval, documents and notes for the PM. The client's files from the bid
 * emails go with the order. Raising generates the order's DXD project ID and sends the internal New Order mail to the
 * PM team. The order is in the currency chosen on the Specs tab (`specsPath`), at its exchange rate.
 */
export default function RaiseOrderForm({ bid, specs, specsPath, blocked, blockedNote, blockedReason, formRef, onRaised, onBidChange }) {
  const { toast, confirm, currentUser } = useApp();
  const [entered, setForm] = useState(() => startForm(bid));
  const files = clientFiles(bid);
  const form = orderForm(specs, entered);
  // The minimum order value is in USD; it is shown in the order's currency too.
  const min = usdInCurrency(form, MIN_ORDER_VALUE_USD);
  const [documents, setDocuments] = useState([]);
  const [showErrors, setShowErrors] = useState(false);
  const [raising, setRaising] = useState(false);
  const [lastRaised, setLastRaised] = useState(null);

  // Saved specs that change (new markets, new bid N or CPIs, another currency or rate) start the final N and CPIs
  // from the bid again.
  const bidLinesKey = useMemo(() => JSON.stringify(orderLines(specs, orderForm(specs, blankOrderForm()))), [specs]);
  useEffect(() => {
    setForm((f) => ({ ...f, n: {}, cpi: {} }));
  }, [bidLinesKey]);

  const groups = scopeRows(specs);
  const multi = groups.length > 1;
  const lines = new Map(orderLines(specs, form).map((l) => [l.key, l]));
  const errors = validateOrderForm(specs, form);
  const pricing = orderPricing(specs, form);
  const priced = isPriced(errors);
  const allowed = priced && canRaiseAtValue(bid.orderApproval, pricing.valueUsd);
  const currency = orderCurrency(form);
  const foreign = currency !== BASE_CURRENCY;
  const err = (key) => (showErrors ? errors[key] || '' : '');

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setLine = (field, key, value) => setForm((f) => ({ ...f, [field]: { ...f[field], [key]: value } }));

  const raise = async (e) => {
    e.preventDefault();
    if (blocked || raising) return;
    if (Object.keys(errors).length) {
      setShowErrors(true);
      toast('warning', 'Fill in the highlighted order details.');
      setTimeout(() => formRef?.current?.querySelector('.is-invalid')?.focus(), 30);
      return;
    }
    if (!allowed) {
      toast('warning', `Orders below ${min} need an approved request first.`);
      return;
    }
    if (bid.orders.length) {
      const ok = await confirm({
        title: 'Raise another order?',
        message: (
          <>
            {bid.code} already has order <strong>{bid.orders.map((o) => o.projectId).join(', ')}</strong>. Raise another one with a new DXD project ID?
          </>
        ),
        confirmText: 'Raise another order',
      });
      if (!ok) return;
    }
    setRaising(true);
    try {
      await Promise.all(documents.map((d) => saveFile(d.id, d.file)));
      const { bid: saved, order } = await biddingApi.raiseOrder(bid.id, { ...form, documents }, currentUser.name);
      toast('success', `${order.projectId} generated: order raised, New Order mail sent to ${PM_INBOX}. ${saved.code} is now ${BID_STATUS.ORDERED}.`, { timeout: 6000 });
      setLastRaised(order);
      setForm(startForm(saved));
      setDocuments([]);
      setShowErrors(false);
      onRaised(saved, order);
    } catch (error) {
      toast('error', `Order was not raised: ${error.message}`);
      if (error.field === 'approval') onBidChange(await biddingApi.get(bid.id).catch(() => bid));
    } finally {
      setRaising(false);
    }
  };

  let submitTitle;
  if (blocked) submitTitle = blockedReason;
  else if (priced && !allowed) submitTitle = `Orders below ${min} need an approved request`;

  const lineInput = (line, field, label, props) => {
    const message = err(`${field}:${line.key}`);
    return (
      <>
        <input
          type="number"
          min={0}
          className={`form-control form-control-sm ${message ? 'is-invalid' : ''}`}
          value={line[field]}
          onChange={(e) => setLine(field, line.key, e.target.value)}
          aria-label={label}
          {...props}
        />
        {message ? <div className="invalid-feedback d-block">{message}</div> : null}
      </>
    );
  };

  return (
    <form ref={formRef} className="card dx-inner-card mb-4 dx-bid-order-form" onSubmit={raise} noValidate>
      <div className="card-body">
        <h6 className="dx-section-title">Raise Order</h6>
        {blockedNote}
        {lastRaised ? (
          <div className="alert alert-success py-2 small" role="status">
            <strong>{lastRaised.projectId}</strong> generated automatically. The order ({formatMoney(lastRaised.total, lastRaised.currency)}) is in the PM
            queue and the New Order mail (&ldquo;&lt;Internal&gt;[New Order] - {lastRaised.bidCode}&rdquo;) went to {PM_INBOX}.{' '}
            <Link to={orderPath(lastRaised.projectId)}>Open in Orders</Link>
          </div>
        ) : null}
        {bid.orders.length ? (
          <div className="alert alert-info py-2 small">
            Already ordered:{' '}
            {bid.orders.map((o) => (
              <span key={o.id} className="d-inline-block mr-2">
                <Link to={orderPath(o.projectId)}>
                  <strong>{o.projectId}</strong>
                </Link>{' '}
                ({formatDateTime(o.receivedAt)})
              </span>
            ))}
          </div>
        ) : null}

        <fieldset disabled={blocked || raising} className="dx-bid-fieldset">
          <Field label="Assigned To" hint="From the bid" htmlFor="order-owner">
            <input id="order-owner" className="form-control" value={bid.assignedTo || UNASSIGNED} readOnly />
          </Field>

          <Field label="Methodology" required htmlFor="order-type" error={err('orderType')} hint={bid.studyType ? 'From the Study Type' : undefined}>
            <select
              id="order-type"
              className={`form-control ${err('orderType') ? 'is-invalid' : ''}`}
              value={form.orderType}
              onChange={(e) => set({ orderType: e.target.value })}
            >
              <option value="">--Choose--</option>
              {ORDER_TYPES.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          {form.orderType === ORDER_TYPE_OTHERS ? (
            <Field label="Other methodology" required htmlFor="order-methodology" error={err('methodology')}>
              <AutoTextarea
                id="order-methodology"
                className={`form-control ${err('methodology') ? 'is-invalid' : ''}`}
                rows={1}
                placeholder="e.g. CATI with online recruitment"
                value={form.methodology}
                onChange={(e) => set({ methodology: e.target.value })}
              />
            </Field>
          ) : null}

          <Field label="Currency" hint="From the specs" htmlFor="order-currency" error={err('currency') || err('currencyOther') || err('fxRate')}>
            <input id="order-currency" className="form-control" value={currencyText(currency, form)} readOnly />
            <small className="d-block mt-1">
              <Link to={specsPath}>Change the currency on the Specs tab</Link>
            </small>
          </Field>

          <Field label="Final N and CPI" required hint="Start from the bid; change them to what was agreed">
            <div className="table-responsive">
              <table className="table table-sm table-bordered dx-table mb-0 dx-bid-final-cpi">
                <thead>
                  <tr>
                    <th scope="col">Mkt</th>
                    <th scope="col">Final N</th>
                    <th scope="col">Final CPI{currency ? ` (${currency})` : ''}</th>
                  </tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={g.id}>
                    {multi ? (
                      <tr className="dx-bid-market-head">
                        <th scope="rowgroup" colSpan={3}>
                          {g.label || 'Target group'}
                        </th>
                      </tr>
                    ) : null}
                    {g.markets.map((m) => {
                      const line = lines.get(lineKey(g.id, m.code));
                      const where = `in ${countryName(m.code)}${multi ? ` for ${g.label || 'target group'}` : ''}`;
                      return (
                        <tr key={m.code}>
                          <td title={countryName(m.code)}>{m.code}</td>
                          <td>
                            {lineInput(line, 'n', `Final N ${where}`, { inputMode: 'numeric', step: 1 })}
                            <div className="dx-bid-cpi-hint">Bid: {Number.isFinite(line.bidN) ? line.bidN.toLocaleString('en-US') : '—'}</div>
                          </td>
                          <td>
                            <div className="dx-bid-money-input">
                              <span aria-hidden="true">{currencyPrefix(currency).trim()}</span>
                              <div>{lineInput(line, 'cpi', `Final CPI ${where}`, { inputMode: 'decimal', step: '0.01' })}</div>
                            </div>
                            <div className="dx-bid-cpi-hint">
                              Bid: {Number.isFinite(line.bidCpi) ? formatMoney(line.bidCpi, currency) : '—'}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </Field>

          <Field label="Expected GM (%)" htmlFor="order-gm" hint="Optional; goes to the PM team in the New Order mail" error={err('gm')}>
            <input
              id="order-gm"
              type="number"
              min={0}
              max={100}
              step="0.1"
              inputMode="decimal"
              className={`form-control ${err('gm') ? 'is-invalid' : ''}`}
              placeholder="e.g. 35"
              value={form.gm}
              onChange={(e) => set({ gm: e.target.value })}
            />
          </Field>
          {specialLabel(specs.special, specs.specialOther) ? (
            <p className="small mb-2">
              Special requirements (SR): <strong>{specialLabel(specs.special, specs.specialOther)}</strong>
            </p>
          ) : null}

          <dl className="dx-bid-order-value" aria-live="polite">
            <div className="dx-bid-order-value-main">
              <dt>Order value{currency ? ` (${currency})` : ''}</dt>
              <dd>{priced ? formatMoney(pricing.value, currency) : '—'}</dd>
            </div>
            {priced ? (
              <>
                {foreign ? (
                  <div>
                    <dt>In USD, at 1 USD = {orderRate(form)}</dt>
                    <dd>{formatUsd(pricing.valueUsd)}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Bid value</dt>
                  <dd>
                    {formatMoney(pricing.bidValue, currency)}
                    {Math.abs(pricing.value - pricing.bidValue) >= 0.005 ? (
                      <span className="dx-bid-order-value-diff"> ({signedMoney(pricing.value - pricing.bidValue, currency)})</span>
                    ) : null}
                  </dd>
                </div>
                {pricing.services > 0 ? (
                  <div>
                    <dt>Includes additional services</dt>
                    <dd>{formatMoney(pricing.services, currency)}</dd>
                  </div>
                ) : null}
              </>
            ) : (
              <div>
                <dt>{errors.fxRate ? 'Enter the exchange rate to see the order value.' : 'Enter N and CPI for every market to see the order value.'}</dt>
              </div>
            )}
          </dl>
        </fieldset>

        {!blocked && priced && belowMinimum(pricing.valueUsd) ? <OrderApproval bid={bid} value={pricing.valueUsd} form={form} onBidChange={onBidChange} /> : null}

        <fieldset disabled={blocked || raising} className="dx-bid-fieldset">
          <Field label="Client files" hint="From the client's emails: sent to the PM with the order automatically">
            {files.length ? (
              <ul className="list-unstyled mb-0 small dx-client-files">
                {files.map((f) => (
                  <li key={`${f.name}-${f.size}`}>
                    &#128206; {f.name} <span className="text-muted">({formatBytes(f.size)}, from {f.from})</span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="small text-muted">The client sent no files on this thread.</span>
            )}
          </Field>
          <Field label="More documents" hint="Screener, questionnaire, project brief or any other document">
            <OrderDocuments value={documents} onChange={setDocuments} disabled={blocked || raising} />
          </Field>
          <Field label="Notes for PM" htmlFor="order-notes" hint="Optional">
            <AutoTextarea
              id="order-notes"
              className="form-control"
              rows={3}
              placeholder="e.g. soft launch 10% first, client wants daily updates"
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </Field>
        </fieldset>
        <button type="submit" className="btn btn-primary rounded-pill px-3" disabled={blocked || raising || (priced && !allowed)} title={submitTitle}>
          {raising ? <ButtonSpinner /> : null}
          Raise Order
        </button>
        <small className="text-muted d-block mt-2">
          A DXD project ID is generated automatically when the order is raised. The bid is marked Ordered and the order goes to the PM queue.
        </small>
      </div>
    </form>
  );
}
