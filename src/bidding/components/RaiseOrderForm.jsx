import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { countryName } from '../../data/constants';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { saveFile } from '../api/fileStore';
import {
  BASE_CURRENCY,
  BID_STATUS,
  CURRENCY_OTHERS,
  MIN_ORDER_VALUE_USD,
  ORDER_CURRENCIES,
  ORDER_TYPE_OTHERS,
  ORDER_TYPES,
  UNASSIGNED,
} from '../constants';
import { currencyPrefix, formatMoney, formatUsd, signedMoney } from '../format';
import {
  belowMinimum,
  blankOrderForm,
  canRaiseAtValue,
  isPriced,
  lineKey,
  orderCurrency,
  orderLines,
  orderPricing,
  orderRate,
  validateOrderForm,
} from '../raiseOrder';
import { scopeRows } from '../specs';
import { orderPath } from '../../orders/paths';
import AutoTextarea from './AutoTextarea';
import OrderApproval from './OrderApproval';
import OrderDocuments from './OrderDocuments';

const MIN = formatUsd(MIN_ORDER_VALUE_USD);

/**
 * Raise Order (Project tab): methodology, currency, final N and CPI per market, the order value they give, the
 * minimum order value approval, documents and notes for the PM. Raising generates the order's DXD project ID.
 */
export default function RaiseOrderForm({ bid, specs, blocked, blockedNote, blockedReason, formRef, onRaised, onBidChange }) {
  const { toast, confirm, currentUser } = useApp();
  const [form, setForm] = useState(blankOrderForm);
  const [documents, setDocuments] = useState([]);
  const [showErrors, setShowErrors] = useState(false);
  const [raising, setRaising] = useState(false);
  const [lastRaised, setLastRaised] = useState(null);

  // Saved specs that change (new markets, new bid N or CPIs) start the final N and CPIs from the bid again.
  const bidLinesKey = useMemo(() => JSON.stringify(orderLines(specs, blankOrderForm())), [specs]);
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

  // Final CPIs typed in the previous currency do not apply to the new one.
  const changeCurrency = (code) => {
    if (Object.keys(form.cpi).length) toast('info', 'The final CPIs were set back to the bid CPIs for the new currency.');
    set({ currency: code, currencyOther: '', fxRate: '', cpi: {} });
  };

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
      toast('warning', `Orders below ${MIN} need an approved request first.`);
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
      toast('success', `${order.projectId} generated: order raised and added to the PM queue. ${saved.code} is now ${BID_STATUS.ORDERED}.`, { timeout: 6000 });
      setLastRaised(order);
      setForm(blankOrderForm());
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
  else if (priced && !allowed) submitTitle = `Orders below ${MIN} need an approved request`;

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
            queue. <Link to={orderPath(lastRaised.projectId)}>Open in Orders</Link>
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

          <Field label="Methodology" required htmlFor="order-type" error={err('orderType')}>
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

          <div className="form-row">
            <div className="col-sm-6">
              <Field label="Currency" required htmlFor="order-currency" error={err('currency')}>
                <select
                  id="order-currency"
                  className={`form-control ${err('currency') ? 'is-invalid' : ''}`}
                  value={form.currency}
                  onChange={(e) => changeCurrency(e.target.value)}
                >
                  {ORDER_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {form.currency === CURRENCY_OTHERS ? (
              <div className="col-sm-6">
                <Field label="Other currency" required htmlFor="order-currency-other" error={err('currencyOther')}>
                  <input
                    id="order-currency-other"
                    className={`form-control ${err('currencyOther') ? 'is-invalid' : ''}`}
                    placeholder="e.g. AED"
                    maxLength={20}
                    value={form.currencyOther}
                    onChange={(e) => set({ currencyOther: e.target.value })}
                  />
                </Field>
              </div>
            ) : null}
          </div>
          {foreign ? (
            <Field label="Exchange rate" required hint="The bid is in USD" htmlFor="order-fx" error={err('fxRate')}>
              <div className="input-group dx-bid-fx-input">
                <div className="input-group-prepend">
                  <span className="input-group-text">1 USD =</span>
                </div>
                <input
                  id="order-fx"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  className={`form-control ${err('fxRate') ? 'is-invalid' : ''}`}
                  value={form.fxRate}
                  onChange={(e) => set({ fxRate: e.target.value })}
                />
                <div className="input-group-append">
                  <span className="input-group-text">{currency || '—'}</span>
                </div>
              </div>
            </Field>
          ) : null}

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
                              {foreign && Number.isFinite(m.cpi) ? ` (${formatUsd(m.cpi)})` : ''}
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

        {!blocked && priced && belowMinimum(pricing.valueUsd) ? <OrderApproval bid={bid} value={pricing.valueUsd} onBidChange={onBidChange} /> : null}

        <fieldset disabled={blocked || raising} className="dx-bid-fieldset">
          <Field label="Documents" hint="Screener, questionnaire, project brief or any other document">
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
