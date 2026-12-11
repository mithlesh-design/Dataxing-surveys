import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageTitle from '../../components/ui/PageTitle';
import Icon from '../../components/Icons';
import { ButtonTabs } from '../../components/ui/Tabs';
import SurveyTableCard from '../../components/surveys/SurveyTableCard';
import { formatDateTime } from '../../utils/format';
import { SegmentTag } from '../../bidding/components/BidBits';
import useNow from '../../bidding/hooks/useNow';
import { PM_INBOX } from '../../bidding/constants';
import { formatUsd } from '../../bidding/format';
import { ORDER_STAGES } from '../../bidding/orders';
import { bidPath } from '../../bidding/paths';
import OrderFilters from '../components/OrderFilters';
import OrderStats from '../components/OrderStats';
import OrderDetailsModal from '../components/OrderDetailsModal';
import OrderNotesModal from '../components/OrderNotesModal';
import { AssignTime, OrderStatusBadge, PmAssignSelect, orderTypeLabel } from '../components/OrderBits';
import useOrderList from '../hooks/useOrderList';
import { ORDERS_PATH, orderPath } from '../paths';

const minutes = (ms) => (Number.isFinite(ms) ? String(Math.round(ms / 60000)) : '');

const EXPORT_COLUMNS = [
  { label: 'Order ID', value: (o) => o.projectId },
  { label: 'Bid ID', value: (o) => o.bidCode },
  { label: 'Order Generated', value: (o) => formatDateTime(o.receivedAt) },
  { label: 'Client', value: (o) => o.client },
  { label: 'Client Email Subject', value: (o) => o.subject },
  { label: 'Client Contact', value: (o) => o.contactName },
  { label: 'Client Email ID', value: (o) => o.contactEmail },
  { label: 'Segment', value: (o) => o.segment },
  { label: 'Order Type', value: (o) => orderTypeLabel(o.orderType) },
  { label: 'Assigned To', value: (o) => o.pmName || 'Unassigned' },
  { label: 'Status', value: (o) => o.status },
  { label: 'First Assigned', value: (o) => formatDateTime(o.firstAssignedAt) },
  { label: 'Time to Assign (min)', value: (o) => minutes(o.assignDurationMs) },
  { label: 'Current Assignment Since', value: (o) => formatDateTime(o.assignedAt) },
  { label: 'Raised By', value: (o) => o.raisedBy },
  { label: 'Order Value (USD)', value: (o) => (o.total || 0).toFixed(2) },
  { label: 'PM Notes', value: (o) => o.notes },
];

// Orders: every order raised from Bidding, waiting for (or assigned to) a PM, with the time each took to assign.
export default function OrderListPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const openKey = params.get('order') || null;
  const list = useOrderList({ exportColumns: EXPORT_COLUMNS });
  const now = useNow(30000);
  const [notesFor, setNotesFor] = useState(null);
  const [detailsVersion, setDetailsVersion] = useState(0);

  const counts = list.stageCounts || {};
  const stageTabs = ORDER_STAGES.map((s) => ({ value: s.value, label: s.label, count: list.loaded ? counts[s.value] ?? 0 : undefined }));

  // Replace, so Back after closing does not open the order again.
  const closeDetails = () => navigate(ORDERS_PATH, { replace: true });
  const notesSaved = () => {
    list.reload();
    setDetailsVersion((v) => v + 1);
  };

  return (
    <>
      <PageTitle
        title="Orders"
        action={
          <div className="d-flex align-items-center flex-wrap dx-bid-title-actions">
            <button
              type="button"
              className="btn btn-outline-light dx-create-btn"
              onClick={list.reload}
              disabled={list.loading}
              title={`Load the latest orders raised to ${PM_INBOX}`}
            >
              <Icon name="refresh" size={18} />
              Refresh
            </button>
          </div>
        }
      />

      <OrderStats stats={list.stats} now={now} />

      <OrderFilters
        values={list.draft}
        onChange={list.setDraft}
        onApply={list.apply}
        onClear={list.clear}
        onExport={list.exportCsv}
        exporting={list.exporting}
        busy={list.loading && !list.loaded}
      />

      <ButtonTabs items={stageTabs} value={list.stage} onChange={list.setStage} label="Order stage" />

      <SurveyTableCard list={list}>
        <table className="table table-sm table-bordered dx-table dx-bid-table dx-ord-table mb-0">
          <thead>
            <tr>
              <th scope="col">Order ID</th>
              <th scope="col">Client Email Subject</th>
              <th scope="col">Client Email ID</th>
              <th scope="col" style={{ minWidth: 140 }}>
                Assigned To
              </th>
              <th scope="col">Time</th>
              <th scope="col" className="text-center">
                Status
              </th>
              <th scope="col">PM Notes</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((o) => (
              <tr key={o.id} className={o.projectId === openKey ? 'dx-row-highlight' : ''}>
                <td className="dx-name-cell">
                  <Link to={orderPath(o.projectId)} className="dx-link-btn dx-bid-code" title={`Open order ${o.projectId}`}>
                    <Icon name="receipt" size={16} />
                    {o.projectId}
                  </Link>
                  <div className="dx-bid-subnote text-nowrap">
                    Bid{' '}
                    {o.bidExists ? (
                      <Link to={bidPath(o.bidId, 'project')} title={`Open bid ${o.bidCode}`}>
                        {o.bidCode}
                      </Link>
                    ) : (
                      o.bidCode
                    )}
                  </div>
                  <div className="dx-bid-subnote">Type {orderTypeLabel(o.orderType)}</div>
                </td>
                <td className="dx-bid-client-cell">
                  <div className="dx-bid-client">
                    {o.client}
                    {o.segment ? <SegmentTag segment={o.segment} /> : null}
                  </div>
                  <div className="dx-bid-subject" title={o.subject}>
                    {o.subject || '—'}
                  </div>
                  {o.total > 0 ? <div className="dx-bid-subnote">Order value {formatUsd(o.total)}</div> : null}
                </td>
                <td className="dx-ord-email-cell">
                  {o.contactEmail ? (
                    <a href={`mailto:${o.contactEmail}`} title={`Email ${o.contactName || o.contactEmail}`}>
                      {o.contactEmail}
                    </a>
                  ) : (
                    '—'
                  )}
                  {o.contactName ? <div className="dx-bid-subnote">{o.contactName}</div> : null}
                </td>
                <td>
                  <PmAssignSelect order={o} onChanged={list.reload} />
                </td>
                <td className="text-nowrap">
                  <div title="Order generated">{formatDateTime(o.receivedAt)}</div>
                  <AssignTime order={o} now={now} />
                </td>
                <td className="text-center">
                  <OrderStatusBadge status={o.status} />
                </td>
                <td className="dx-ord-notes-cell">
                  <div className="d-flex align-items-start">
                    <span className={`dx-ord-notes ${o.notes ? '' : 'text-muted'}`} title={o.notes || undefined}>
                      {o.notes || '—'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 ml-2 dx-ord-notes-edit"
                      onClick={() => setNotesFor(o)}
                      aria-label={`Edit PM notes for ${o.projectId}`}
                      title="Edit PM notes"
                    >
                      <Icon name="edit" size={15} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SurveyTableCard>

      <OrderDetailsModal
        orderKey={openKey}
        version={detailsVersion}
        now={now}
        onClose={closeDetails}
        onChanged={list.reload}
        onEditNotes={setNotesFor}
      />
      <OrderNotesModal order={notesFor} onClose={() => setNotesFor(null)} onSaved={notesSaved} />
    </>
  );
}
