import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { ErrorState, Spinner } from '../../components/ui/States';
import { countryName } from '../../data/constants';
import { SALES_READ_ONLY } from '../../data/users';
import { biddingApi } from '../api/biddingApi';
import AdditionalMarkets from '../components/AdditionalMarkets';
import AssigneeSelect from '../components/AssigneeSelect';
import { SegmentTags } from '../components/BidBits';
import InternalNotes from '../components/InternalNotes';
import { OrderAfterSale } from '../components/OrderChanges';
import { orderPath } from '../../orders/paths';
import OrderQueue from '../components/OrderQueue';
import RaiseOrderForm from '../components/RaiseOrderForm';
import { PM_INBOX, devicesLabel, segmentLabel, specialLabel } from '../constants';
import { ORDERS_PATH } from '../../orders/paths';
import { formatMoney, signedMoney } from '../format';
import { BASE_CURRENCY } from '../constants';
import { currencyCode, isForeign, rateLabel } from '../currency';
import { specsInCurrency } from '../raiseOrder';
import { isComplete, quotedServices, scopeRows, specsTotal } from '../specs';

const show = (v, suffix = '') => (Number.isFinite(v) ? `${v.toLocaleString('en-US')}${suffix}` : '—');

// Tab 3: confirm the approved scope, raise the order to the PM team (only once the bid is assigned), record
// countries added to the study later, and see the PM order queue.
export default function BidProjectTab() {
  const { bid, setBid, canEdit, reload, basePath, savedSpecs, specsDirty } = useOutletContext();
  const location = useLocation();
  const [queue, setQueue] = useState({ loading: true, error: '', orders: [] });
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
    formRef.current.querySelector('select:enabled')?.focus({ preventScroll: true });
  }, [location.state]);

  // A change to an order of this bid (its PM, its additional countries) also shows on the bid, so refresh both.
  const onOrderChanged = (order) => {
    loadQueue(true);
    if (order.bidId === bid.id) reload();
  };

  // The scope in the bid's currency, as on the Specs tab and in the quote (saved specs always have a rate).
  const priced = specsInCurrency(savedSpecs);
  const currency = priced ? currencyCode(savedSpecs) : BASE_CURRENCY;
  const pricedSpecs = priced || savedSpecs;
  const money = (v) => formatMoney(v, currency);
  const scope = scopeRows(pricedSpecs);
  const complete = isComplete(savedSpecs);
  const services = quotedServices(pricedSpecs);
  const total = specsTotal(pricedSpecs);

  const raised = (saved, order) => {
    setBid(saved);
    setHighlightId(order.id);
    loadQueue(true);
  };

  let blockedNote = null;
  let blockedReason = '';
  if (!canEdit) {
    blockedReason = SALES_READ_ONLY;
    blockedNote = <div className="alert alert-secondary py-2 small">{SALES_READ_ONLY}</div>;
  } else if (!bid.assignedTo) {
    blockedReason = 'Assign the bid first';
    blockedNote = (
      <div className="alert alert-warning py-2 small">
        <label htmlFor="order-assign" className="mb-1">
          <strong>Assign this bid to a team member first.</strong> Orders can only be raised from an assigned bid.
        </label>
        <AssigneeSelect id="order-assign" bid={bid} onChanged={setBid} />
      </div>
    );
  } else if (specsDirty) {
    blockedReason = 'Save the specs first';
    blockedNote = (
      <div className="alert alert-warning py-2 small">
        Specs have unsaved changes. <Link to={`${basePath}/specs`}>Save them on the Specs tab</Link>; the order uses the saved specs.
      </div>
    );
  } else if (!complete) {
    blockedReason = 'Complete the specs first';
    blockedNote = (
      <div className="alert alert-warning py-2 small">
        Every target group needs LOI, IR, at least one market, and N and CPI for each market (or a ticked Overall N to split over them).
        Complete them on the{' '}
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
                  {canEdit ? 'Edit specs' : 'View specs'}
                </Link>
              </div>
              <p className="small text-muted mb-2">
                Study type: <strong className="text-body">{bid.studyTypeLabel || '—'}</strong> &middot; Device compatibility:{' '}
                <strong className="text-body">{devicesLabel(savedSpecs.devices)}</strong> &middot; Special requirements (SR):{' '}
                <strong className="text-body">{specialLabel(savedSpecs.special, savedSpecs.specialOther) || 'None'}</strong>
              </p>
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
                        CPI ({currency})
                      </th>
                      <th scope="col" className="text-right">
                        Total ({currency})
                      </th>
                    </tr>
                  </thead>
                  {scope.map((g) => (
                    <tbody key={g.id} className="dx-bid-scope-group">
                      {g.markets.length ? (
                        g.markets.map((m, i) => (
                          <tr key={m.code}>
                            {i === 0 ? (
                              <td rowSpan={g.markets.length}>
                                <strong>{g.label || '—'}</strong>
                                <SegmentTags segments={g.segments} className="d-block" />
                                {g.overallN ? <div className="dx-bid-subnote">Overall N {show(g.overallN)}</div> : null}
                              </td>
                            ) : null}
                            <td title={countryName(m.code)}>{m.code}</td>
                            <td className="text-right">{show(m.n)}</td>
                            <td className="text-right">{show(g.loi, ' min')}</td>
                            <td className="text-right">{show(g.ir, '%')}</td>
                            <td className="text-right">{Number.isFinite(m.cpi) ? money(m.cpi) : '—'}</td>
                            <td className="text-right">{money(m.total)}</td>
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
                          <td className="text-right">{signedMoney(a.amount, currency)}</td>
                        </tr>
                      ))}
                      {g.adjustments.length ? (
                        <tr className="dx-bid-scope-extra font-weight-bold">
                          <td colSpan={6}>{g.label || 'Target group'} total</td>
                          <td className="text-right">{money(g.total)}</td>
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
                          <td className="text-right">{money(sv.cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  ) : null}
                  <tfoot>
                    <tr className="dx-total-row">
                      <td colSpan={6}>
                        Total bid value ({segmentLabel(bid.segments)})
                        {priced && isForeign(savedSpecs) ? <div className="dx-bid-subnote font-weight-normal">In {currency} at {rateLabel(savedSpecs)}</div> : null}
                      </td>
                      <td className="text-right">{money(total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-5">
          <RaiseOrderForm
            bid={bid}
            specs={savedSpecs}
            specsPath={`${basePath}/specs`}
            blocked={Boolean(blockedReason)}
            blockedNote={blockedNote}
            blockedReason={blockedReason}
            formRef={formRef}
            onRaised={raised}
            onBidChange={setBid}
          />
        </div>
      </div>

      {bid.orders.map((o) => (
        <div key={o.id} className="card dx-inner-card mb-4">
          <div className="card-body">
            <div className="d-flex align-items-center justify-content-between flex-wrap">
              <h6 className="dx-section-title mb-0">
                After the order: <Link to={orderPath(o.projectId)}>{o.projectId}</Link>
              </h6>
              <small className="text-muted">
                PM: {o.pmName || 'not assigned'} &middot; {o.status} &middot; order value {formatMoney(o.total, o.currency)}
              </small>
            </div>
            <p className="small text-muted mb-0">
              Spec changes by the PM, Sales requests, N revisions and the closing value, under {bid.code} / {o.projectId}.
            </p>
            <OrderAfterSale order={o} onChanged={onOrderChanged} />
          </div>
        </div>
      ))}

      {bid.orders.length ? <InternalNotes bid={bid} onSaved={setBid} /> : null}

      {bid.orders.length ? (
        <div className="card dx-inner-card mb-4">
          <div className="card-body">
            <h6 className="dx-section-title">Additional countries</h6>
            <p className="small text-muted">
              Countries added to the study after the order was raised. They are kept apart from the original specs, and a market the PM adds in the
              project setup shows up here too.
            </p>
            {bid.orders.map((o) => (
              <AdditionalMarkets key={o.id} order={o} editable={canEdit} onChanged={onOrderChanged} />
            ))}
          </div>
        </div>
      ) : null}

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
            <OrderQueue orders={queue.orders} currentBidId={bid.id} highlightId={highlightId} readOnly={!canEdit} onChanged={onOrderChanged} />
          ) : null}
        </div>
      </div>
    </>
  );
}
