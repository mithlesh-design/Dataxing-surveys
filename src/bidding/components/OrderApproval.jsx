import { useEffect, useState } from 'react';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { canApproveOrders } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { MIN_ORDER_VALUE_USD, ORDER_APPROVERS } from '../constants';
import { approvalState, usdInCurrency } from '../raiseOrder';
import AutoTextarea from './AutoTextarea';

/**
 * Minimum order value check below the order value: orders under MIN_ORDER_VALUE_USD need an approved request
 * before they can be raised. Shows the request form, the pending request (with the approver's decision, which only
 * a Manager / TL can record) or the outcome. `value` is the order value in USD at the final N and CPIs entered; the
 * minimum and the approvals are in USD too, and are shown in the order's currency (`form`) with their USD amount.
 */
export default function OrderApproval({ bid, value, form, onBidChange }) {
  const { toast, currentUser } = useApp();
  const money = (usd) => usdInCurrency(form || {}, usd);
  const min = money(MIN_ORDER_VALUE_USD);
  const approval = bid.orderApproval || null;
  const status = approvalState(approval, value);
  const canDecide = canApproveOrders(currentUser);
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
      `Approval requested from ${approver} for ${money(value)}.`,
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
      approve ? `Approved: an order of ${money(approval.amount)} can now be raised.` : 'Approval request rejected.',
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
        Send request for {money(value)}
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
      <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => setRequesting(true)}>
        {label}
      </button>
    );

  if (status === 'pending') {
    return (
      <div className="alert alert-info py-2 small dx-bid-approval" role="status">
        <div className="font-weight-bold">Approval pending &middot; {approval.approver}</div>
        <div>
          Order of {money(approval.amount)} (below the {min} minimum), requested by {approval.requestedBy}, {formatDateTime(approval.requestedAt)}.
        </div>
        <div className="dx-bid-approval-reason">Reason: {approval.reason}</div>
        {Math.abs(value - approval.amount) >= 0.005 ? (
          <div className="text-danger mt-1">The order value is now {money(value)}; the request is for {money(approval.amount)}.</div>
        ) : null}
        <div className="dx-bid-approval-decide">
          <span className="dx-mini-label d-block">Approver decision ({approval.approver})</span>
          {canDecide ? (
            <>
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
            </>
          ) : (
            <div className="mb-2">Waiting for a Manager / TL to record the decision.</div>
          )}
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
          {formatDateTime(approval.decidedAt)} &middot; covers an order of {money(approval.amount)} or more (below the {min} minimum).
        </div>
        {approval.decisionNote ? <div className="dx-bid-approval-reason">Note: {approval.decisionNote}</div> : null}
      </div>
    );
  }

  let tone = 'warning';
  let message = (
    <>
      The minimum order value is <strong>{min}</strong>; this order is <strong>{money(value)}</strong>. Orders below the minimum need approval
      before they can be raised.
    </>
  );
  let action = 'Request approval';
  if (status === 'rejected') {
    tone = 'danger';
    message = (
      <>
        <strong>{approval.approver} rejected</strong> an order of {money(approval.amount)} ({formatDateTime(approval.decidedAt)})
        {approval.decisionNote ? `: ${approval.decisionNote}` : '.'} Change the final N or CPIs to reach {min}, or request approval again.
      </>
    );
    action = 'Request again';
  } else if (status === 'outdated') {
    message = (
      <>
        {approval.approver} approved an order of {money(approval.amount)} or more, but this order is now <strong>{money(value)}</strong>.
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
