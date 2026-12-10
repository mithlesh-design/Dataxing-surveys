import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { Field, RadioGroup } from '../../components/ui/FormBits';
import { ButtonSpinner, ErrorState, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { PM_NAMES, countryName } from '../../data/constants';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import OrderQueue from '../components/OrderQueue';
import { BID_STATUS, ORDER_TYPES, PM_INBOX, UNASSIGNED } from '../constants';
import { formatUsd } from '../format';
import { isComplete, scopeRows, specsTotal } from '../specs';

const BLANK_ORDER = { orderType: ORDER_TYPES[0].code, pmName: '', notes: '' };

const show = (v, suffix = '') => (Number.isFinite(v) ? `${v.toLocaleString('en-US')}${suffix}` : '—');

// Tab 3: confirm the approved scope, raise the order to the PM team and see the PM order queue.
export default function BidProjectTab() {
  const { bid, setBid, reload, basePath, savedSpecs, specsDirty } = useOutletContext();
  const location = useLocation();
  const { toast, confirm, currentUser } = useApp();
  const [queue, setQueue] = useState({ loading: true, error: '', orders: [] });
  const [form, setForm] = useState(BLANK_ORDER);
  const [raising, setRaising] = useState(false);
  const [highlightId, setHighlightId] = useState(null);
  const formRef = useRef(null);

  const loadQueue = useCallback(async (silent = false) => {
    if (!silent) setQueue((q) => ({ ...q, loading: true, error: '' }));
    try {
      const orders = await biddingApi.listOrders();
      setQueue({ loading: false, error: '', orders });
    } catch (err) {
      setQueue((q) => ({ ...q, loading: false, error: err.message }));
    }
  }, []);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  // "Raise Order" in the header (or the status dropdown) jumps here and focuses the form.
  useEffect(() => {
    if (!location.state?.focusOrder || !formRef.current) return;
    formRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    formRef.current.querySelector('input, select')?.focus({ preventScroll: true });
  }, [location.state]);

  // A reassigned order of this bid also adds to its activity log, so refresh the bid too.
  const onOrderChanged = (order) => {
    loadQueue(true);
    if (order.bidId === bid.id) reload();
  };

  const scope = scopeRows(savedSpecs);
  const complete = isComplete(savedSpecs);
  const total = specsTotal(savedSpecs);
  const blocked = !complete || specsDirty;

  const raise = async (e) => {
    e.preventDefault();
    if (blocked) return;
    if (bid.orders.length) {
      const ok = await confirm({
        title: 'Raise another order?',
        message: (
          <>
            {bid.code} already has order <strong>{bid.orders.map((o) => o.projectId).join(', ')}</strong>. Raise another one with a new project ID?
          </>
        ),
        confirmText: 'Raise another order',
      });
      if (!ok) return;
    }
    setRaising(true);
    try {
      const { bid: saved, order } = await biddingApi.raiseOrder(bid.id, form, currentUser.name);
      toast(
        'success',
        `Order ${order.projectId} raised and sent to ${PM_INBOX}${order.pmName ? `, assigned to ${order.pmName}` : ''}. ${saved.code} is now ${BID_STATUS.ORDERED}.`,
        { timeout: 6000 },
      );
      setBid(saved);
      setHighlightId(order.id);
      setForm(BLANK_ORDER);
      loadQueue(true);
    } catch (err) {
      toast('error', `Order was not raised: ${err.message}`);
    } finally {
      setRaising(false);
    }
  };

  let blockedNote = null;
  if (specsDirty) {
    blockedNote = (
      <div className="alert alert-warning py-2 small">
        Specs have unsaved changes. <Link to={`${basePath}/specs`}>Save them on the Specs tab</Link>; the order uses the saved specs.
      </div>
    );
  } else if (!complete) {
    blockedNote = (
      <div className="alert alert-warning py-2 small">
        Complete N, LOI, IR, CPI and Mkt for every target group on the <Link to={`${basePath}/specs`}>Specs tab</Link> before raising an order.
      </div>
    );
  }

  return (
    <>
      <div className="row">
        <div className="col-lg-7">
          <div className="card dx-inner-card mb-4">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h6 className="dx-section-title mb-0">Approved bid scope</h6>
                <Link to={`${basePath}/specs`} className="btn btn-link btn-sm p-0">
                  Edit specs
                </Link>
              </div>
              <div className="table-responsive">
                <table className="table table-sm table-bordered dx-table mb-0">
                  <thead>
                    <tr>
                      <th scope="col">Target group</th>
                      <th scope="col">Mkt</th>
                      <th scope="col" className="text-right">
                        N
                      </th>
                      <th scope="col" className="text-right">
                        LOI
                      </th>
                      <th scope="col" className="text-right">
                        IR
                      </th>
                      <th scope="col" className="text-right">
                        CPI
                      </th>
                      <th scope="col" className="text-right">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {scope.map((r) => (
                      <tr key={r.id}>
                        <td>{r.label || '—'}</td>
                        <td title={r.market ? countryName(r.market) : undefined}>{r.market || '—'}</td>
                        <td className="text-right">{show(r.n)}</td>
                        <td className="text-right">{show(r.loi, ' min')}</td>
                        <td className="text-right">{show(r.ir, '%')}</td>
                        <td className="text-right">{Number.isFinite(r.cpi) ? formatUsd(r.cpi) : '—'}</td>
                        <td className="text-right">{formatUsd(r.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="dx-total-row">
                      <td colSpan={6}>Total bid value ({savedSpecs.segment})</td>
                      <td className="text-right">{formatUsd(total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-5">
          <form ref={formRef} className="card dx-inner-card mb-4 dx-bid-order-form" onSubmit={raise} noValidate>
            <div className="card-body">
              <h6 className="dx-section-title">Raise Order</h6>
              {blockedNote}
              {bid.orders.length ? (
                <div className="alert alert-info py-2 small">
                  Already ordered:{' '}
                  {bid.orders.map((o) => (
                    <span key={o.id} className="d-inline-block mr-2">
                      <strong>{o.projectId}</strong> ({formatDateTime(o.receivedAt)})
                    </span>
                  ))}
                </div>
              ) : null}
              <Field label="Order Type" required>
                <RadioGroup
                  name="order-type"
                  options={ORDER_TYPES.map((t) => ({ value: t.code, label: t.label }))}
                  value={form.orderType}
                  onChange={(v) => setForm((f) => ({ ...f, orderType: v }))}
                />
              </Field>
              <Field label="Assign PM" htmlFor="order-pm" hint={`Every order is sent to ${PM_INBOX}`}>
                <select
                  id="order-pm"
                  className="form-control"
                  value={form.pmName || UNASSIGNED}
                  onChange={(e) => setForm((f) => ({ ...f, pmName: e.target.value === UNASSIGNED ? '' : e.target.value }))}
                >
                  <option value={UNASSIGNED}>Unassigned (PM team picks it up)</option>
                  {PM_NAMES.map((n) => (
                    <option key={n} value={n}>
                      Assigned: {n}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Notes for PM" htmlFor="order-notes" hint="Optional">
                <textarea
                  id="order-notes"
                  className="form-control"
                  rows={3}
                  maxLength={500}
                  placeholder="e.g. soft launch 10% first, client wants daily updates"
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </Field>
              <button
                type="submit"
                className="btn btn-primary rounded-pill px-3"
                disabled={blocked || raising}
                title={blocked ? 'Complete and save the specs first' : undefined}
              >
                {raising ? <ButtonSpinner /> : null}
                Raise Order
              </button>
              <small className="text-muted d-block mt-2">Creates a new DXD project ID, marks this bid Ordered and adds it to the PM queue.</small>
            </div>
          </form>
        </div>
      </div>

      <div className="card dx-inner-card mb-4">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center flex-wrap mb-2">
            <h6 className="dx-section-title mb-0">PM Order Queue</h6>
            <small className="text-muted">
              {PM_INBOX} &middot; {queue.orders.length} order{queue.orders.length === 1 ? '' : 's'}
            </small>
          </div>
          {queue.error ? (
            <div className="mb-2">
              <ErrorState message={queue.error} onRetry={() => loadQueue()} />
            </div>
          ) : null}
          {queue.loading && !queue.orders.length ? <Spinner label="Loading orders" /> : null}
          {!queue.loading && (!queue.error || queue.orders.length) ? (
            <OrderQueue orders={queue.orders} currentBidId={bid.id} highlightId={highlightId} onChanged={onOrderChanged} />
          ) : null}
        </div>
      </div>
    </>
  );
}
