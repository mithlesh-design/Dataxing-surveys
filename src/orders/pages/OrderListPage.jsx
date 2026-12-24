import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageTitle from '../../components/ui/PageTitle';
import Icon from '../../components/Icons';
import { ButtonTabs } from '../../components/ui/Tabs';
import SurveyTableCard from '../../components/surveys/SurveyTableCard';
import { formatDate, formatDateTime, formatTime12 } from '../../utils/format';
import { useApp } from '../../context/AppContext';
import { countryName } from '../../data/constants';
import { PM_NOTES_LOCKED, canEditPmNotes } from '../../data/users';
import { SegmentTags } from '../../bidding/components/BidBits';
import useNow from '../../bidding/hooks/useNow';
import { BASE_CURRENCY, PM_INBOX, segmentLabel } from '../../bidding/constants';
import { formatMoney, formatUsd } from '../../bidding/format';
import { ORDER_STAGES, targetingText } from '../../bidding/orders';
import { bidPath } from '../../bidding/paths';
import OrderFilters from '../components/OrderFilters';
import OrderStats from '../components/OrderStats';
import OrderDetailsModal from '../components/OrderDetailsModal';
import OrderNotesModal from '../components/OrderNotesModal';
import { AssignTime, OrderFlags, OrderStatusBadge, PmAssignSelect, ProjectAction, Targeting } from '../components/OrderBits';
import useOrderList from '../hooks/useOrderList';
import { ORDERS_PATH, orderPath } from '../paths';

const minutes = (ms) => (Number.isFinite(ms) ? String(Math.round(ms / 60000)) : '');
const money = (v) => (Number.isFinite(v) ? v.toFixed(2) : '');

const EXPORT_COLUMNS = [
  { label: 'Order ID', value: (o) => o.projectId },
  { label: 'Bid ID', value: (o) => o.bidCode },
  { label: 'Order Generated', value: (o) => formatDateTime(o.receivedAt) },
  { label: 'Client', value: (o) => o.client },
  { label: 'Segment', value: (o) => segmentLabel(o.segments) },
  { label: 'Market', value: (o) => o.marketSummary.map((m) => m.code).join(', ') },
  { label: 'N', value: (o) => o.marketSummary.map((m) => `${m.code} ${m.n}`).join(', ') },
  { label: 'Final CPI', value: (o) => o.marketSummary.map((m) => `${m.code} ${m.cpi}`).join(', ') },
  { label: 'Additional Countries', value: (o) => o.additionalMarkets.map((m) => (m.n ? `${m.code} ${m.n}` : m.code)).join(', ') },
  { label: 'Targeting', value: (o) => o.targeting.groups.join('; ') },
  { label: 'LOI', value: (o) => targetingText(o.targeting, 'loi') },
  { label: 'IR', value: (o) => targetingText(o.targeting, 'ir') },
  { label: 'Device Compatibility', value: (o) => o.targeting.device },
  { label: 'Special Requirements (SR)', value: (o) => o.specialLabel },
  { label: 'Expected GM (%)', value: (o) => (Number.isFinite(o.gm) ? o.gm : '') },
  { label: 'Methodology', value: (o) => o.typeLabel },
  { label: 'Currency', value: (o) => o.currency },
  { label: 'Order Value', value: (o) => money(o.total) },
  { label: 'Order Value (USD)', value: (o) => money(o.totalUsd) },
  { label: 'Original Order Value', value: (o) => money(o.originalTotal) },
  { label: 'Closing Value', value: (o) => (o.closureCheck ? money(o.closureCheck.value) : '') },
  { label: 'Closing Difference', value: (o) => (o.closureCheck ? money(o.closureCheck.diff) : '') },
  { label: 'Spec Changes', value: (o) => o.changes.length },
  { label: 'N Revision Pending', value: (o) => (o.pendingRevision ? 'Yes' : '') },
  { label: 'Assigned To', value: (o) => o.pmName || 'Unassigned' },
  { label: 'Status', value: (o) => o.status },
  { label: 'First Assigned', value: (o) => formatDateTime(o.firstAssignedAt) },
  { label: 'Time to Assign (min)', value: (o) => minutes(o.assignDurationMs) },
  { label: 'Current Assignment Since', value: (o) => formatDateTime(o.assignedAt) },
  { label: 'Project', value: (o) => (o.project ? `${o.project.projectId} ${o.project.projectName}` : '') },
  { label: 'Raised By', value: (o) => o.raisedBy },
  { label: 'Client Email Subject', value: (o) => o.subject },
  { label: 'Client Email ID', value: (o) => o.contactEmail },
  { label: 'PM Notes', value: (o) => o.notes },
  { label: 'Documents', value: (o) => o.documents.map((d) => d.name).join('; ') },
];

// Orders: every order raised from Bidding, waiting for (or assigned to) a PM, with the time each took to assign.
// The list shows what a TL needs to allocate an order (client, market, CPI, targeting); the bid email details
// (subject, client email) are in the order details. Assigned orders can create their survey project.
export default function OrderListPage() {
  const navigate = useNavigate();
  const { currentUser } = useApp();
  const canEditNotes = canEditPmNotes(currentUser);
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

      <SurveyTableCard list={list} numbered>
        <table className="table table-sm table-bordered dx-table dx-bid-table dx-ord-table mb-0">
          <thead>
            <tr>
              <th scope="col">Order ID</th>
              <th scope="col">Client</th>
              <th scope="col">Market</th>
              <th scope="col" className="text-right">
                CPI
              </th>
              <th scope="col">Targeting</th>
              <th scope="col" style={{ minWidth: 130 }}>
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
                  <div className="dx-bid-subnote dx-ord-type" title={o.typeLabel}>
                    <strong>{o.typeLabel}</strong>
                  </div>
                </td>
                <td className="dx-ord-client-cell">
                  <div className="dx-bid-client">
                    {o.client}
                    <SegmentTags segments={o.segments} />
                  </div>
                  {o.total > 0 ? (
                    <div className="dx-bid-subnote" title={o.currency === BASE_CURRENCY ? undefined : formatUsd(o.totalUsd)}>
                      Order value {formatMoney(o.total, o.currency)}
                    </div>
                  ) : null}
                  {o.documents.length ? (
                    <div className="dx-bid-subnote" title={o.documents.map((d) => d.name).join('\n')}>
                      <Icon name="attachFile" size={13} />
                      {o.documents.length} document{o.documents.length === 1 ? '' : 's'}
                    </div>
                  ) : null}
                </td>
                <td className="dx-ord-market-cell">
                  {o.marketSummary.length
                    ? o.marketSummary.map((m) => (
                        <div key={m.code} className="dx-ord-line" title={m.name}>
                          <strong>{m.code}</strong> <span className="text-muted">N={m.n.toLocaleString('en-US')}</span>
                        </div>
                      ))
                    : '—'}
                  {o.additionalMarkets.map((m) => (
                    <div key={m.id} className="dx-ord-line dx-ord-added" title={`${countryName(m.code)}, added after the order by ${m.addedBy}`}>
                      <strong>+{m.code}</strong> {Number.isFinite(m.n) ? <span className="text-muted">N={m.n.toLocaleString('en-US')}</span> : null}
                    </div>
                  ))}
                </td>
                <td className="text-right dx-ord-cpi-cell">
                  {o.marketSummary.length
                    ? o.marketSummary.map((m) => (
                        <div key={m.code} className="dx-ord-line" title={`Final CPI in ${m.name}`}>
                          {m.cpi || '—'}
                        </div>
                      ))
                    : '—'}
                  {o.additionalMarkets.map((m) => (
                    <div key={m.id} className="dx-ord-line" title={`CPI in ${countryName(m.code)}`}>
                      {Number.isFinite(m.cpi) ? formatMoney(m.cpi, o.currency) : '—'}
                    </div>
                  ))}
                </td>
                <td className="dx-ord-target-cell">
                  <Targeting targeting={o.targeting} />
                </td>
                <td>
                  <PmAssignSelect order={o} onChanged={list.reload} />
                </td>
                <td className="dx-ord-time-cell">
                  <div title={`Order generated ${formatDateTime(o.receivedAt)}`}>
                    {formatDate(o.receivedAt)} <span className="text-nowrap">{formatTime12(o.receivedAt)}</span>
                  </div>
                  <AssignTime order={o} now={now} />
                </td>
                <td className="text-center dx-ord-status-cell">
                  <OrderStatusBadge status={o.status} />
                  <OrderFlags order={o} />
                  <div className="mt-1">
                    <ProjectAction order={o} />
                  </div>
                </td>
                <td className="dx-ord-notes-cell">
                  <div className="d-flex align-items-start" title={canEditNotes ? undefined : PM_NOTES_LOCKED}>
                    <span className={`dx-ord-notes ${o.notes ? '' : 'text-muted'}`} title={o.notes || undefined}>
                      {o.notes || '—'}
                    </span>
                    {canEditNotes ? (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 ml-2 dx-ord-notes-edit"
                        onClick={() => setNotesFor(o)}
                        aria-label={`Edit PM notes for ${o.projectId}`}
                        title="Edit PM notes"
                      >
                        <Icon name="edit" size={15} />
                      </button>
                    ) : null}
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
