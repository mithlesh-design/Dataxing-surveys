import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { Field, RadioGroup } from '../../components/ui/FormBits';
import { ButtonSpinner, ErrorState, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { countryName } from '../../data/constants';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import OrderQueue from '../components/OrderQueue';
import { BID_STATUS, MAX_ORDER_NOTES_LENGTH, ORDER_TYPES, PM_INBOX } from '../constants';
import { ORDERS_PATH } from '../../orders/paths';
import { formatUsd } from '../format';
import { isComplete, quotedServices, scopeRows, signedUsd, specsTotal } from '../specs';

const BLANK_ORDER = { orderType: ORDER_TYPES[0].code, notes: '' };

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
  const services = quotedServices(savedSpecs);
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
      toast('success', `Order ${order.projectId} raised and added to the PM queue. ${saved.code} is now ${BID_STATUS.ORDERED}.`, { timeout: 6000 });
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
        Every target group needs LOI, IR, at least one market, and N and CPI for each market. Complete them on the{' '}
        <Link to={`${basePath}/specs`}>Specs tab</Link> before raising an order.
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
                  {scope.map((g) => (
                    <tbody key={g.id} className="dx-bid-scope-group">
                      {g.markets.length ? (
                        g.markets.map((m, i) => (
                          <tr key={m.code}>
                            {i === 0 ? (
                              <td rowSpan={g.markets.length} className="font-weight-bold">
                                {g.label || '—'}
                              </td>
                            ) : null}
                            <td title={countryName(m.code)}>{m.code}</td>
                            <td className="text-right">{show(m.n)}</td>
                            <td className="text-right">{show(g.loi, ' min')}</td>
                            <td className="text-right">{show(g.ir, '%')}</td>
                            <td className="text-right">{Number.isFinite(m.cpi) ? formatUsd(m.cpi) : '—'}</td>
                            <td className="text-right">{formatUsd(m.total)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td className="font-weight-bold">{g.label || '—'}</td>
                          <td colSpan={6} className="text-muted">
                            No markets selected
                          </td>
                        </tr>
                      )}
                      {g.adjustments.map((a, i) => (
                        <tr key={`adj-${i}`} className="dx-bid-scope-extra">
                          <td colSpan={6}>{a.label}</td>
                          <td className="text-right">{signedUsd(a.amount)}</td>
                        </tr>
                      ))}
                      {g.adjustments.length ? (
                        <tr className="dx-bid-scope-extra font-weight-bold">
                          <td colSpan={6}>{g.label || 'Target group'} total</td>
                          <td className="text-right">{formatUsd(g.total)}</td>
                        </tr>
                      ) : null}
                      {g.notes.map((n, i) => (
                        <tr key={`note-${i}`} className="dx-bid-scope-extra">
                          <td colSpan={7}>
                            {n.label}: {n.value}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                  {services.length ? (
                    <tbody className="dx-bid-scope-group">
                      <tr className="dx-bid-scope-extra font-weight-bold">
                        <td colSpan={7}>Additional services</td>
                      </tr>
                      {services.map((sv) => (
                        <tr key={sv.id}>
                          <td colSpan={6}>
                            {sv.name}
                            {sv.timeline ? <span className="text-muted"> &middot; {sv.timeline}</span> : null}
                          </td>
                          <td className="text-right">{formatUsd(sv.cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  ) : null}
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
              <Field label="Notes for PM" htmlFor="order-notes" hint="Optional">
                <textarea
                  id="order-notes"
                  className="form-control"
                  rows={3}
                  maxLength={MAX_ORDER_NOTES_LENGTH}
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
              {PM_INBOX} &middot; {queue.orders.length} order{queue.orders.length === 1 ? '' : 's'} &middot; <Link to={ORDERS_PATH}>Open Orders</Link>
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
