import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { countryName } from '../../data/constants';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { BID_STATUS, MIN_ORDER_VALUE_USD, ORDER_APPROVERS, ORDER_TYPE_OTHERS, ORDER_TYPES } from '../constants';
import { formatUsd } from '../format';
import { approvalState, belowMinimum, blankOrderForm, canRaiseAtValue, defaultFinalCpis, finalCpiKey, orderPricing, validateOrderForm } from '../raiseOrder';
import { scopeRows, servicesTotal, signedUsd } from '../specs';
import { orderPath } from '../../orders/paths';
import AutoTextarea from './AutoTextarea';

const show = (v) => (Number.isFinite(v) ? v.toLocaleString('en-US') : '—');
const MIN = formatUsd(MIN_ORDER_VALUE_USD);

/**
 * Minimum order value check below the order value: orders under MIN_ORDER_VALUE_USD need an approved request
 * before they can be raised. Shows the request form, the pending request (with the approver's decision) or the
 * outcome. `value` is the order value at the Final CPIs entered so far; `priced` is false while a Final CPI is
 * missing (no request can be made for an incomplete value).
 */
function ApprovalPanel({ bid, value, priced, onBidChange }) {
  const { toast, currentUser } = useApp();
  const approval = bid.orderApproval || null;
  const status = approvalState(approval, value);
  const [requesting, setRequesting] = useState(false);
  const [approver, setApprover] = useState(ORDER_APPROVERS[0]);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [showError, setShowError] = useState(false);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    setRequesting(false);
    setNote('');
  }, [approval?.id, approval?.status]);

  if (status === 'not-needed') return null;

  const call = async (key, fn, success) => {
    setBusy(key);
    try {
      const saved = await fn();
      onBidChange(saved);
      toast('success', success);
      return true;
    } catch (err) {
      toast('error', err.message);
      return false;
    } finally {
      setBusy('');
    }
  };

  const sendRequest = async () => {
    if (!reason.trim()) {
      setShowError(true);
      return;
    }
    const ok = await call(
      'request',
      () => biddingApi.requestOrderApproval(bid.id, { amount: value, approver, reason }, currentUser.name),
      `Approval requested from ${approver} for ${formatUsd(value)}.`,
    );
    if (ok) {
      setReason('');
      setShowError(false);
    }
  };

  const decide = (approve) =>
    call(
      approve ? 'approve' : 'reject',
      () => biddingApi.decideOrderApproval(bid.id, { approve, note }, currentUser.name),
      approve ? `Approved: an order of ${formatUsd(approval.amount)} can now be raised.` : 'Approval request rejected.',
    );

  const withdraw = () => call('withdraw', () => biddingApi.withdrawOrderApproval(bid.id, currentUser.name), 'Approval request withdrawn.');

  const requestForm = (
    // Not a <form>: the panel sits inside the Raise Order form.
    <div className="dx-bid-approval-form">
      <div className="form-row">
        <div className="col-12">
          <Field label="Approver" required htmlFor="approval-approver" className="mb-2">
            <select id="approval-approver" className="form-control form-control-sm" value={approver} onChange={(e) => setApprover(e.target.value)}>
              {ORDER_APPROVERS.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="col-12">
          <Field label="Reason" required htmlFor="approval-reason" className="mb-2" error={showError && !reason.trim() ? 'Give a reason.' : ''}>
            <AutoTextarea
              id="approval-reason"
              className={`form-control form-control-sm ${showError && !reason.trim() ? 'is-invalid' : ''}`}
              rows={2}
              placeholder="e.g. pilot order, client will scale up next month"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              autoFocus
            />
          </Field>
        </div>
      </div>
      <button type="button" className="btn btn-warning btn-sm mr-2" onClick={sendRequest} disabled={Boolean(busy)}>
        {busy === 'request' ? <ButtonSpinner /> : null}
        Send request for {formatUsd(value)}
      </button>
      <button type="button" className="btn btn-light btn-sm" onClick={() => setRequesting(false)} disabled={Boolean(busy)}>
        Cancel
      </button>
    </div>
  );

  const requestButton = (label) =>
    requesting ? (
      requestForm
    ) : (
      <button
        type="button"
        className="btn btn-outline-dark btn-sm"
        onClick={() => setRequesting(true)}
        disabled={!priced}
        title={priced ? undefined : 'Enter a final CPI for every market first'}
      >
        {label}
      </button>
    );

  if (status === 'pending') {
    return (
      <div className="alert alert-info py-2 small dx-bid-approval" role="status">
        <div className="font-weight-bold">Approval pending &middot; {approval.approver}</div>
        <div>
          Order of {formatUsd(approval.amount)} (below the {MIN} minimum), requested by {approval.requestedBy}, {formatDateTime(approval.requestedAt)}.
        </div>
        <div className="dx-bid-approval-reason">Reason: {approval.reason}</div>
        {Math.abs(value - approval.amount) >= 0.005 ? (
          <div className="text-danger mt-1">The order value is now {formatUsd(value)}; the request is for {formatUsd(approval.amount)}.</div>
        ) : null}
        <div className="dx-bid-approval-decide">
          <span className="dx-mini-label d-block">Approver decision ({approval.approver})</span>
          <input
            className="form-control form-control-sm mb-2"
            placeholder="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            aria-label="Approval note"
          />
          <button type="button" className="btn btn-success btn-sm mr-2" onClick={() => decide(true)} disabled={Boolean(busy)}>
            {busy === 'approve' ? <ButtonSpinner /> : null}
            Approve
          </button>
          <button type="button" className="btn btn-outline-danger btn-sm mr-2" onClick={() => decide(false)} disabled={Boolean(busy)}>
            {busy === 'reject' ? <ButtonSpinner /> : null}
            Reject
          </button>
          <button type="button" className="btn btn-link btn-sm p-0" onClick={withdraw} disabled={Boolean(busy)}>
            Withdraw request
          </button>
        </div>
      </div>
    );
  }

  if (status === 'approved') {
    return (
      <div className="alert alert-success py-2 small dx-bid-approval" role="status">
        <div className="font-weight-bold">Approved by {approval.approver}</div>
        <div>
          {formatDateTime(approval.decidedAt)} &middot; covers an order of {formatUsd(approval.amount)} or more (below the {MIN} minimum).
        </div>
        {approval.decisionNote ? <div className="dx-bid-approval-reason">Note: {approval.decisionNote}</div> : null}
      </div>
    );
  }

  let tone = 'warning';
  let message = (
    <>
      The minimum order value is <strong>{MIN}</strong>; this order is <strong>{formatUsd(value)}</strong>. Orders below the minimum need approval
      before they can be raised.
    </>
  );
  let action = 'Request approval';
  if (status === 'rejected') {
    tone = 'danger';
    message = (
      <>
        <strong>{approval.approver} rejected</strong> an order of {formatUsd(approval.amount)} ({formatDateTime(approval.decidedAt)})
        {approval.decisionNote ? `: ${approval.decisionNote}` : '.'} Change the final CPIs to reach {MIN}, or request approval again.
      </>
    );
    action = 'Request again';
  } else if (status === 'outdated') {
    message = (
      <>
        {approval.approver} approved an order of {formatUsd(approval.amount)} or more, but this order is now <strong>{formatUsd(value)}</strong>.
        Request approval for the new value.
      </>
    );
    action = 'Request again';
  }
  return (
    <div className={`alert alert-${tone} py-2 small dx-bid-approval`} role="status">
      <div className="mb-2">{message}</div>
      {requestButton(action)}
    </div>
  );
}

/**
 * Raise Order (Project tab): order type, Final CPI per market, GM, the order value they give, the minimum order
 * value approval and notes for the PM. Raising generates the order's DXD project ID.
 */
export default function RaiseOrderForm({ bid, specs, blocked, blockedNote, formRef, onRaised, onBidChange }) {
  const { toast, confirm, currentUser } = useApp();
  const [form, setForm] = useState(() => blankOrderForm(specs));
  const [showErrors, setShowErrors] = useState(false);
  const [raising, setRaising] = useState(false);
  const [lastRaised, setLastRaised] = useState(null);

  // Saved specs that change (new markets, new bid CPIs) reset the Final CPIs to the new bid CPIs.
  const defaultsKey = useMemo(() => JSON.stringify(defaultFinalCpis(specs)), [specs]);
  useEffect(() => {
    setForm((f) => ({ ...f, finalCpi: JSON.parse(defaultsKey) }));
  }, [defaultsKey]);

  const groups = scopeRows(specs);
  const multi = groups.length > 1;
  const errors = validateOrderForm(specs, form);
  const pricing = orderPricing(specs, form);
  const priced = !Object.keys(errors).some((k) => k.startsWith('cpi:'));
  const below = belowMinimum(pricing.value);
  const allowed = canRaiseAtValue(bid.orderApproval, pricing.value);
  const services = servicesTotal(specs);
  const err = (key) => (showErrors ? errors[key] || '' : '');

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setCpi = (key, value) => setForm((f) => ({ ...f, finalCpi: { ...f.finalCpi, [key]: value } }));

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
      const { bid: saved, order } = await biddingApi.raiseOrder(bid.id, form, currentUser.name);
      toast('success', `${order.projectId} generated: order raised and added to the PM queue. ${saved.code} is now ${BID_STATUS.ORDERED}.`, { timeout: 6000 });
      setLastRaised(order);
      setForm(blankOrderForm(specs));
      setShowErrors(false);
      onRaised(saved, order);
    } catch (error) {
      toast('error', `Order was not raised: ${error.message}`);
      if (error.field === 'approval') onBidChange(await biddingApi.get(bid.id).catch(() => bid));
    } finally {
      setRaising(false);
    }
  };

  return (
    <form ref={formRef} className="card dx-inner-card mb-4 dx-bid-order-form" onSubmit={raise} noValidate>
      <div className="card-body">
        <h6 className="dx-section-title">Raise Order</h6>
        {blockedNote}
        {lastRaised ? (
          <div className="alert alert-success py-2 small" role="status">
            <strong>{lastRaised.projectId}</strong> generated automatically. The order ({formatUsd(lastRaised.total)}) is in the PM queue.{' '}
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
          <Field label="Order Type" required htmlFor="order-type" error={err('orderType')}>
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
            <Field label="Methodology details" required htmlFor="order-methodology" error={err('methodology')}>
              <AutoTextarea
                id="order-methodology"
                className={`form-control ${err('methodology') ? 'is-invalid' : ''}`}
                rows={2}
                placeholder="Describe the methodology, e.g. CATI with online recruitment"
                value={form.methodology}
                onChange={(e) => set({ methodology: e.target.value })}
              />
            </Field>
          ) : null}

          <Field label="Final CPI" required hint="Starts at the bid CPI; change it to the agreed CPI">
            <div className="table-responsive">
              <table className="table table-sm table-bordered dx-table mb-0 dx-bid-final-cpi">
                <thead>
                  <tr>
                    <th scope="col">Mkt</th>
                    <th scope="col" className="text-right">
                      N
                    </th>
                    <th scope="col" className="text-right">
                      Bid CPI
                    </th>
                    <th scope="col">Final CPI (USD)</th>
                  </tr>
                </thead>
                {groups.map((g) => (
                  <tbody key={g.id}>
                    {multi ? (
                      <tr className="dx-bid-market-head">
                        <th scope="rowgroup" colSpan={4}>
                          {g.label || 'Target group'}
                        </th>
                      </tr>
                    ) : null}
                    {g.markets.map((m) => {
                      const key = finalCpiKey(g.id, m.code);
                      const message = err(`cpi:${key}`);
                      return (
                        <tr key={m.code}>
                          <td title={countryName(m.code)}>{m.code}</td>
                          <td className="text-right">{show(m.n)}</td>
                          <td className="text-right text-muted">{Number.isFinite(m.cpi) ? formatUsd(m.cpi) : '—'}</td>
                          <td>
                            <div className="input-group input-group-sm">
                              <div className="input-group-prepend">
                                <span className="input-group-text">$</span>
                              </div>
                              <input
                                type="number"
                                inputMode="decimal"
                                min={0}
                                step="0.01"
                                className={`form-control ${message ? 'is-invalid' : ''}`}
                                value={form.finalCpi[key] ?? ''}
                                onChange={(e) => setCpi(key, e.target.value)}
                                aria-label={`Final CPI in ${countryName(m.code)}${multi ? ` for ${g.label || 'target group'}` : ''}`}
                              />
                            </div>
                            {message ? <div className="invalid-feedback d-block">{message}</div> : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </Field>

          <Field label="GM" required hint="Gross margin of the order" htmlFor="order-gm" error={err('gm')}>
            <div className="input-group dx-bid-gm-input">
              <input
                id="order-gm"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step="any"
                className={`form-control ${err('gm') ? 'is-invalid' : ''}`}
                placeholder="e.g. 35"
                value={form.gm}
                onChange={(e) => set({ gm: e.target.value })}
              />
              <div className="input-group-append">
                <span className="input-group-text">%</span>
              </div>
            </div>
          </Field>

          <dl className="dx-bid-order-value" aria-live="polite">
            <div className="dx-bid-order-value-main">
              <dt>Order value (USD)</dt>
              <dd>{formatUsd(pricing.value)}</dd>
            </div>
            <div>
              <dt>Bid value</dt>
              <dd>
                {formatUsd(pricing.bidValue)}
                {Math.abs(pricing.value - pricing.bidValue) >= 0.005 ? <span className="dx-bid-order-value-diff"> ({signedUsd(pricing.value - pricing.bidValue)})</span> : null}
              </dd>
            </div>
            {services > 0 ? (
              <div>
                <dt>Includes additional services</dt>
                <dd>{formatUsd(services)}</dd>
              </div>
            ) : null}
            <div>
              <dt>GM</dt>
              <dd>{pricing.gmAmount !== null ? `${formatUsd(pricing.gmAmount)} (${pricing.gmPercent}%)` : '—'}</dd>
            </div>
          </dl>
        </fieldset>

        {!blocked && below ? <ApprovalPanel bid={bid} value={pricing.value} priced={priced} onBidChange={onBidChange} /> : null}

        <fieldset disabled={blocked || raising} className="dx-bid-fieldset">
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
        <button
          type="submit"
          className="btn btn-primary rounded-pill px-3"
          disabled={blocked || raising || !allowed}
          title={blocked ? 'Complete and save the specs first' : !allowed ? `Orders below ${MIN} need an approved request` : undefined}
        >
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
