import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/ui/Modal';
import Icon from '../../components/Icons';
import { ErrorState, Spinner } from '../../components/ui/States';
import { countryName } from '../../data/constants';
import { PM_NOTES_LOCKED, canEditPmNotes } from '../../data/users';
import { useApp } from '../../context/AppContext';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../../bidding/api/biddingApi';
import { downloadDocument } from '../../bidding/api/fileStore';
import AdditionalMarkets from '../../bidding/components/AdditionalMarkets';
import { SegmentTags } from '../../bidding/components/BidBits';
import { formatBytes, formatDuration, formatMoney, formatUsd, signedMoney } from '../../bidding/format';
import { BASE_CURRENCY, MIN_ORDER_VALUE_USD } from '../../bidding/constants';
import { MARKET_SOURCE, assignmentTime, durationLabel } from '../../bidding/orders';
import { bidPath } from '../../bidding/paths';
import AssignmentEmailModal from './AssignmentEmailModal';
import { AssignTime, OrderStatusBadge, PmAssignSelect, ProjectAction } from './OrderBits';

const by = (e) => (e.who ? ` by ${e.who}` : '');
const names = (codes) => codes.map(countryName).join(', ');

const EVENT_TITLE = {
  created: (e) => `Order generated${by(e)}`,
  assigned: (e) => `Assigned to ${e.pmName}${by(e)}`,
  reassigned: (e) => `Reassigned from ${e.from} to ${e.pmName}${by(e)}`,
  unassigned: (e) => `Unassigned${e.from ? ` (was ${e.from})` : ''}${by(e)}, back in the queue`,
  notes: (e) => `PM notes updated${by(e)}`,
  project: (e) => `Project ${e.projectId} created${by(e)}`,
  email: (e) => `Email with the order details to ${e.pmName}`,
  markets: (e) => `Additional countries ${e.action}${e.source === MARKET_SOURCE.PROJECT ? ' in the project setup' : ''}${by(e)}: ${names(e.codes)}`,
};

// Every stage of the order with its timestamp: bid email → (approval below the minimum) → order generated →
// waiting → PM assignment(s) → project created.
function Timeline({ order, now, onOpenEmail }) {
  const items = [];
  if (order.bidReceivedAt) {
    items.push({ key: 'bid', title: `Bid email received (${order.bidCode})`, at: order.bidReceivedAt, tone: 'muted' });
  }
  if (order.approval) {
    items.push({
      key: 'approval',
      title: `Approved below the ${formatUsd(MIN_ORDER_VALUE_USD)} minimum by ${order.approval.approver}`,
      at: order.approval.decidedAt,
      note: `Requested by ${order.approval.requestedBy}`,
      tone: 'done',
    });
  }
  order.history.forEach((e) => {
    let note = '';
    let action = null;
    if (e.type === 'project') note = e.projectName || '';
    if (e.type === 'email') {
      note = e.to;
      const email = (order.emails || []).find((m) => m.at === e.at);
      if (email) action = { label: 'View email', run: () => onOpenEmail(email) };
    }
    if (e.type === 'created' && order.bidReceivedAt) note = `${formatDuration(new Date(e.at) - new Date(order.bidReceivedAt))} after the bid email`;
    if (e.type === 'assigned' && e.at === order.firstAssignedAt && Number.isFinite(order.assignDurationMs)) {
      note = `Time to assign: ${durationLabel(order.assignDurationMs)}`;
    }
    items.push({ key: e.id, title: (EVENT_TITLE[e.type] || (() => e.type))(e), at: e.at, note, action, tone: e.type === 'unassigned' ? 'warn' : 'done' });
  });
  if (!order.pmName) {
    const { tone } = assignmentTime(order, now);
    const waited = Math.max(0, now - new Date(order.waitingSince).getTime());
    items.push({
      key: 'waiting',
      title: 'Waiting for a PM',
      at: order.waitingSince,
      note: `${durationLabel(waited)} so far`,
      tone: tone === 'ok' ? 'pending' : tone,
    });
  }
  return (
    <ol className="dx-ord-timeline">
      {items.map((it) => (
        <li key={it.key} className={`dx-ord-timeline-item dx-ord-timeline-${it.tone}`}>
          <div className="dx-ord-timeline-title">{it.title}</div>
          <div className="dx-ord-timeline-meta">
            {it.at ? formatDateTime(it.at) : null}
            {it.at && it.note ? ' · ' : null}
            {it.note}
            {it.action ? (
              <>
                {' · '}
                <button type="button" className="btn btn-link btn-sm p-0 dx-ord-timeline-action" onClick={it.action.run}>
                  {it.action.label}
                </button>
              </>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

const show = (v, suffix = '') => (Number.isFinite(v) ? `${v.toLocaleString('en-US')}${suffix}` : '—');

// Scope as it was approved when the order was raised.
function ScopeTable({ order }) {
  const scope = order.scope || [];
  const services = order.services || [];
  const money = (v) => formatMoney(v, order.currency);
  if (!scope.length && !services.length) return <p className="text-muted mb-0">The scope was not captured for this order.</p>;
  return (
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
              Bid CPI
            </th>
            <th scope="col" className="text-right">
              Final CPI
            </th>
            <th scope="col" className="text-right">
              Total
            </th>
          </tr>
        </thead>
        {scope.map((g) => (
          <tbody key={g.id} className="dx-bid-scope-group">
            {g.markets.map((m, i) => (
              <tr key={m.code}>
                {i === 0 ? (
                  <td rowSpan={g.markets.length}>
                    <strong>{g.label || '—'}</strong>
                    <SegmentTags segments={g.segments} className="d-block" />
                    {g.overallN ? <div className="dx-bid-subnote">Overall N {show(g.overallN)}</div> : null}
                  </td>
                ) : null}
                <td title={countryName(m.code)}>{m.code}</td>
                <td className="text-right">
                  {show(m.n)}
                  {Number.isFinite(m.bidN) && m.bidN !== m.n ? <div className="dx-bid-subnote">Bid: {show(m.bidN)}</div> : null}
                </td>
                <td className="text-right">{show(g.loi, ' min')}</td>
                <td className="text-right">{show(g.ir, '%')}</td>
                <td className="text-right text-muted">{Number.isFinite(m.bidCpi) ? money(m.bidCpi) : '—'}</td>
                <td className="text-right">{Number.isFinite(m.cpi) ? money(m.cpi) : '—'}</td>
                <td className="text-right">{money(m.total)}</td>
              </tr>
            ))}
            {g.adjustments.map((a, i) => (
              <tr key={`adj-${i}`} className="dx-bid-scope-extra">
                <td colSpan={7}>{a.label}</td>
                <td className="text-right">{signedMoney(a.amount, order.currency)}</td>
              </tr>
            ))}
            {g.notes.map((n, i) => (
              <tr key={`note-${i}`} className="dx-bid-scope-extra">
                <td colSpan={8}>
                  {n.label}: {n.value}
                </td>
              </tr>
            ))}
          </tbody>
        ))}
        {services.length ? (
          <tbody className="dx-bid-scope-group">
            <tr className="dx-bid-scope-extra font-weight-bold">
              <td colSpan={8}>Additional services</td>
            </tr>
            {services.map((sv) => (
              <tr key={sv.id}>
                <td colSpan={7}>
                  {sv.name}
                  {sv.timeline ? <span className="text-muted"> &middot; {sv.timeline}</span> : null}
                </td>
                <td className="text-right">{money(sv.cost)}</td>
              </tr>
            ))}
          </tbody>
        ) : null}
        <tfoot>
          {Number.isFinite(order.bidTotal) && Math.abs(order.bidTotal - (order.total || 0)) >= 0.005 ? (
            <tr className="dx-bid-scope-extra">
              <td colSpan={7}>Bid value (at the bid N and CPIs)</td>
              <td className="text-right">{money(order.bidTotal)}</td>
            </tr>
          ) : null}
          <tr className="dx-total-row">
            <td colSpan={7}>Order value (at the final N and CPIs, {order.currency})</td>
            <td className="text-right">{money(order.total || 0)}</td>
          </tr>
          {order.currency !== BASE_CURRENCY ? (
            <tr className="dx-bid-scope-extra">
              <td colSpan={7}>In USD, at 1 USD = {order.fxRate} {order.currency}</td>
              <td className="text-right">{formatUsd(order.totalUsd)}</td>
            </tr>
          ) : null}
        </tfoot>
      </table>
    </div>
  );
}

// Documents attached when the order was raised.
function Documents({ list }) {
  const { toast } = useApp();
  const open = async (doc) => {
    try {
      if (!(await downloadDocument(doc))) toast('error', `${doc.name} is not stored in this browser.`);
    } catch {
      toast('error', `${doc.name} could not be opened.`);
    }
  };
  return (
    <ul className="list-unstyled mb-0">
      {list.map((d) => (
        <li key={d.id}>
          <button type="button" className="btn btn-link btn-sm p-0 text-left" onClick={() => open(d)} title={`Download ${d.name}`}>
            <Icon name="download" size={14} className="mr-1" />
            {d.name}
          </button>{' '}
          <span className="text-muted small">
            {d.type} &middot; {formatBytes(d.size)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Detail({ label, children }) {
  return (
    <div className="col-sm-6 dx-ord-detail">
      <div className="dx-ord-detail-label">{label}</div>
      <div className="dx-ord-detail-value">{children}</div>
    </div>
  );
}

// Order details, opened from the Order ID (URL /admin/orders?order=<Order ID>). `orderKey` null = closed.
// `version` changes when the order was edited outside the modal (PM notes), to load it again.
export default function OrderDetailsModal({ orderKey, version = 0, now, onClose, onChanged, onEditNotes }) {
  const { currentUser } = useApp();
  const [state, setState] = useState({ loading: false, error: '', order: null });
  const [email, setEmail] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!orderKey) {
      setState({ loading: false, error: '', order: null });
      return undefined;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: '' }));
    biddingApi
      .getOrder(orderKey)
      .then((order) => {
        if (!cancelled) setState({ loading: false, error: '', order });
      })
      .catch((err) => {
        if (!cancelled) setState({ loading: false, error: err.message, order: null });
      });
    return () => {
      cancelled = true;
    };
  }, [orderKey, reloadKey, version]);

  const changed = (saved) => {
    setState((s) => ({ ...s, order: saved }));
    onChanged(saved);
  };

  const { order, loading, error } = state;
  // A reload after an edit elsewhere (PM notes) keeps showing the order meanwhile.
  const current = order && (order.projectId === orderKey || order.id === orderKey) ? order : null;

  let body;
  if (!current && loading) body = <Spinner className="py-4" label="Loading order" />;
  else if (!current && error) body = <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />;
  else if (current) {
    body = (
      <>
        <div className="row">
          <Detail label="Bid ID">
            {current.bidExists ? (
              <Link to={bidPath(current.bidId, 'project')} className="dx-bid-code">
                <Icon name="mail" size={15} />
                {current.bidCode}
              </Link>
            ) : (
              current.bidCode
            )}
          </Detail>
          <Detail label="Client">
            {current.client}
            <SegmentTags segments={current.segments} />
          </Detail>
          <Detail label="Client Email Subject">{current.subject || '—'}</Detail>
          <Detail label="Client Email ID">
            {current.contactEmail ? <a href={`mailto:${current.contactEmail}`}>{current.contactEmail}</a> : '—'}
            {current.contactName ? <div className="dx-bid-subnote">{current.contactName}</div> : null}
          </Detail>
          <Detail label="Methodology">
            <span className="badge badge-dark dx-bid-type-badge">{current.typeLabel}</span>
          </Detail>
          <Detail label="Order Value">
            {formatMoney(current.total || 0, current.currency)}
            {current.currency !== BASE_CURRENCY ? <span className="text-muted"> ({formatUsd(current.totalUsd)})</span> : null}
            {current.approval ? (
              <div className="dx-bid-subnote">
                Below the {formatUsd(MIN_ORDER_VALUE_USD)} minimum, approved by {current.approval.approver} ({formatDateTime(current.approval.decidedAt)})
              </div>
            ) : null}
          </Detail>
          <Detail label="Device Compatibility">{current.targeting.device || '—'}</Detail>
          <Detail label="Raised By">
            {current.raisedBy || '—'}
            {current.bidOwner && current.bidOwner !== current.raisedBy ? <div className="dx-bid-subnote">Bid owner: {current.bidOwner}</div> : null}
          </Detail>
          <Detail label="Assigned To (PM)">
            <PmAssignSelect order={current} onChanged={changed} id="order-detail-pm" className="dx-ord-detail-select" />
          </Detail>
          <Detail label="Status">
            <OrderStatusBadge status={current.status} /> <AssignTime order={current} now={now} />
          </Detail>
          <Detail label="Project">
            {current.project || current.pmName ? (
              <>
                <ProjectAction order={current} />
                {current.project ? (
                  <div className="dx-bid-subnote">
                    {current.project.projectName} &middot; created {formatDateTime(current.project.createdAt)}
                    {current.project.createdBy ? ` by ${current.project.createdBy}` : ''}
                  </div>
                ) : (
                  <div className="dx-bid-subnote">Opens Create Survey prefilled from this order; every field stays editable.</div>
                )}
              </>
            ) : (
              <span className="text-muted">Assign a PM to create the project.</span>
            )}
          </Detail>
          <div className="col-12 dx-ord-detail">
            <div className="dx-ord-detail-label">
              PM Notes
              {canEditPmNotes(currentUser) ? (
                <button type="button" className="btn btn-link btn-sm p-0 ml-2" onClick={() => onEditNotes(current)}>
                  Edit
                </button>
              ) : (
                <span className="dx-ord-detail-lock">{PM_NOTES_LOCKED}</span>
              )}
            </div>
            <div className="dx-ord-detail-value dx-ord-notes-full">{current.notes || <span className="text-muted">No notes</span>}</div>
          </div>
          <div className="col-12 dx-ord-detail">
            <div className="dx-ord-detail-label">Documents</div>
            <div className="dx-ord-detail-value">
              {current.documents.length ? <Documents list={current.documents} /> : <span className="text-muted">No documents attached</span>}
            </div>
          </div>
        </div>

        <h6 className="dx-section-title mt-3">Timeline</h6>
        <Timeline order={current} now={now} onOpenEmail={setEmail} />

        <h6 className="dx-section-title mt-3">Approved scope</h6>
        <ScopeTable order={current} />

        <h6 className="dx-section-title mt-3">Additional countries</h6>
        <AdditionalMarkets order={current} />
      </>
    );
  }

  return (
    <Modal
      show={Boolean(orderKey)}
      onClose={onClose}
      size="lg"
      title={
        <h5 className="mb-0 dx-ord-modal-title">
          Order {current?.projectId || orderKey}
          {current ? <OrderStatusBadge status={current.status} /> : null}
        </h5>
      }
      bodyClassName="dx-ord-details"
    >
      {body}
      <AssignmentEmailModal email={email} onClose={() => setEmail(null)} />
    </Modal>
  );
}
