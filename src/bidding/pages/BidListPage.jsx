import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageTitle from '../../components/ui/PageTitle';
import Icon from '../../components/Icons';
import { ButtonTabs } from '../../components/ui/Tabs';
import { ButtonSpinner } from '../../components/ui/States';
import SurveyTableCard from '../../components/surveys/SurveyTableCard';
import { useApp } from '../../context/AppContext';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import BidFilters from '../components/BidFilters';
import AssigneeSelect from '../components/AssigneeSelect';
import BidStatusSelect from '../components/BidStatusSelect';
import { SegmentTag, Turnaround } from '../components/BidBits';
import useBidList from '../hooks/useBidList';
import useNow from '../hooks/useNow';
import { BID_STAGES, BIDS_INBOX } from '../constants';
import { formatUsd, turnaround } from '../format';
import { bidPath, createBidPath } from '../paths';

const EXPORT_COLUMNS = [
  { label: 'Bid ID', value: (b) => b.code },
  { label: 'Received', value: (b) => formatDateTime(b.receivedAt) },
  { label: 'Client', value: (b) => b.client },
  { label: 'Contact', value: (b) => b.contactName },
  { label: 'Contact Email', value: (b) => b.contactEmail },
  { label: 'Subject', value: (b) => b.subject },
  { label: 'Segment', value: (b) => b.segment },
  { label: 'Assigned To', value: (b) => b.assignedTo || 'Unassigned' },
  { label: 'Status', value: (b) => b.status },
  { label: 'Reason', value: (b) => b.statusReason },
  { label: 'Turnaround', value: (b) => turnaround(b).label },
  { label: 'Bid Value (USD)', value: (b) => b.total.toFixed(2) },
  { label: 'Project IDs', value: (b) => b.projectIds.join(' ') },
];

// Bids Q: every bid email received at the sales inbox, with inline assignment and status.
export default function BidListPage() {
  const navigate = useNavigate();
  const { toast, currentUser } = useApp();
  const list = useBidList({ exportColumns: EXPORT_COLUMNS });
  const [syncing, setSyncing] = useState(false);
  const now = useNow();

  const syncEmails = async () => {
    setSyncing(true);
    try {
      const added = await biddingApi.syncInbox(currentUser.name);
      if (added.length) {
        toast('success', `${added.length} new bid email${added.length === 1 ? '' : 's'} synced from ${BIDS_INBOX}: ${added.map((b) => b.code).join(', ')}.`);
        list.reload();
      } else {
        toast('info', `No new bid emails in ${BIDS_INBOX}.`);
      }
    } catch (err) {
      toast('error', `Sync failed: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const counts = list.stageCounts || {};
  const stageTabs = BID_STAGES.map((s) => ({ value: s.value, label: s.label, count: list.loaded ? counts[s.value] ?? 0 : undefined }));

  return (
    <>
      <PageTitle
        title="Bidding"
        action={
          <div className="d-flex align-items-center flex-wrap dx-bid-title-actions">
            <button
              type="button"
              className="btn btn-outline-light dx-create-btn"
              onClick={syncEmails}
              disabled={syncing}
              title={`Pull new bid emails from ${BIDS_INBOX}`}
            >
              {syncing ? <ButtonSpinner /> : <Icon name="refresh" size={18} />}
              Sync Emails
            </button>
            <button type="button" className="btn btn-primary dx-create-btn" onClick={() => navigate(createBidPath())}>
              <Icon name="add" size={18} />
              Create Bid
            </button>
          </div>
        }
      />

      <BidFilters
        values={list.draft}
        onChange={list.setDraft}
        onApply={list.apply}
        onClear={list.clear}
        onExport={list.exportCsv}
        exporting={list.exporting}
        busy={list.loading && !list.loaded}
      />

      <ButtonTabs items={stageTabs} value={list.stage} onChange={list.setStage} label="Bid stage" />

      <SurveyTableCard list={list}>
        <table className="table table-sm table-bordered dx-table dx-bid-table mb-0">
          <thead>
            <tr>
              <th scope="col">Bid ID</th>
              <th scope="col">Client &amp; Email Subject</th>
              <th scope="col" style={{ minWidth: 130 }}>
                Assigned To
              </th>
              <th scope="col">Time</th>
              <th scope="col" className="text-center" style={{ minWidth: 150 }}>
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((b) => (
              <tr key={b.id}>
                <td className="dx-name-cell">
                  <Link to={bidPath(b.id, 'email')} className="dx-link-btn dx-bid-code" title={`Open the bid email for ${b.code}`}>
                    <Icon name="mail" size={16} />
                    {b.code}
                  </Link>
                  {b.messages > 1 ? <div className="dx-bid-subnote">{b.messages} messages</div> : null}
                </td>
                <td className="dx-bid-client-cell">
                  <div className="dx-bid-client">
                    {b.client}
                    <SegmentTag segment={b.segment} />
                  </div>
                  <div className="dx-bid-subject" title={b.subject}>
                    {b.subject}
                  </div>
                  {b.total > 0 ? <div className="dx-bid-subnote">Bid value {formatUsd(b.total)}</div> : null}
                </td>
                <td>
                  <AssigneeSelect bid={b} onChanged={list.reload} />
                </td>
                <td className="text-nowrap">
                  <div>{formatDateTime(b.receivedAt)}</div>
                  <Turnaround bid={b} now={now} />
                </td>
                <td>
                  <BidStatusSelect bid={b} onChanged={list.reload} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SurveyTableCard>
    </>
  );
}
