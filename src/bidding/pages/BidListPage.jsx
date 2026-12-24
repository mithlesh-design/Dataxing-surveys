import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageTitle from '../../components/ui/PageTitle';
import Icon from '../../components/Icons';
import { ButtonTabs } from '../../components/ui/Tabs';
import { ButtonSpinner } from '../../components/ui/States';
import SurveyTableCard from '../../components/surveys/SurveyTableCard';
import { useApp } from '../../context/AppContext';
import { canEditBids, isManager } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { biddingApi, subscribeToReplies } from '../api/biddingApi';
import BidFilters from '../components/BidFilters';
import BiddingNav from '../components/BiddingNav';
import AssigneeSelect from '../components/AssigneeSelect';
import BidStatusSelect from '../components/BidStatusSelect';
import { NewBidDot, NewReplies, SegmentTags, Turnaround } from '../components/BidBits';
import { AckStatus, AcknowledgeButton } from '../components/Acknowledge';
import useBidList from '../hooks/useBidList';
import useNow from '../hooks/useNow';
import { BID_STAGES, BIDS_INBOX, segmentLabel } from '../constants';
import { formatMoney, turnaround } from '../format';
import { bidPath, createBidPath } from '../paths';

const lastAck = (b) => b.acknowledgements[b.acknowledgements.length - 1];

const EXPORT_COLUMNS = [
  { label: 'Bid ID', value: (b) => b.code },
  { label: 'Received', value: (b) => formatDateTime(b.receivedAt) },
  { label: 'Client', value: (b) => b.client },
  { label: 'Contact', value: (b) => b.contactName },
  { label: 'Contact Email', value: (b) => b.contactEmail },
  { label: 'Subject', value: (b) => b.subject },
  { label: 'Segment', value: (b) => segmentLabel(b.segments) },
  { label: 'Assigned To', value: (b) => b.assignedTo || 'Unassigned' },
  { label: 'Status', value: (b) => b.status },
  { label: 'Reason', value: (b) => b.statusReason },
  { label: 'Turnaround', value: (b) => turnaround(b).label },
  { label: 'Acknowledged', value: (b) => (b.acknowledged ? formatDateTime(b.acknowledgements[0].at) : '') },
  { label: 'Committed Response Time', value: (b) => (b.acknowledged ? lastAck(b).label : '') },
  { label: 'Update Due', value: (b) => (b.acknowledged ? formatDateTime(lastAck(b).dueAt) : '') },
  { label: 'Currency', value: (b) => b.currency },
  { label: 'Bid Value', value: (b) => (Number.isFinite(b.total) ? b.total.toFixed(2) : '') },
  { label: 'Bid Value (USD)', value: (b) => b.totalUsd.toFixed(2) },
  { label: 'Project IDs', value: (b) => b.projectIds.join(' ') },
  { label: 'Study Type', value: (b) => b.studyTypeLabel },
  { label: 'Follow-ups Sent', value: (b) => b.followUps },
  { label: 'Possible Duplicate Of', value: (b) => b.duplicates.map((d) => d.code).join(' ') },
];

// Bids Q: every bid email received at the sales inbox, with inline assignment and status.
export default function BidListPage() {
  const navigate = useNavigate();
  const { toast, currentUser } = useApp();
  const list = useBidList({ exportColumns: EXPORT_COLUMNS });
  const [syncing, setSyncing] = useState(false);
  const [allocating, setAllocating] = useState(false);
  const now = useNow();
  const canEdit = canEditBids(currentUser);
  const { reload } = list;

  // Client replies that arrive while the list is open show up right away.
  useEffect(() => subscribeToReplies(reload), [reload]);

  const syncEmails = async () => {
    setSyncing(true);
    try {
      const { bids, replies, threaded = [], duplicates = [] } = await biddingApi.syncInbox(currentUser.name);
      if (bids.length) {
        toast('success', `${bids.length} new bid email${bids.length === 1 ? '' : 's'} synced from ${BIDS_INBOX}: ${bids.map((b) => b.code).join(', ')}.`);
      }
      // Emails on an existing thread went to that bid instead of becoming new bids.
      if (threaded.length) {
        toast(
          'info',
          `${threaded.length} email${threaded.length === 1 ? '' : 's'} added to an existing thread (not new bids): ${threaded
            .map((t) => `${t.code}${t.revision ? ' (revised specs)' : ''}${t.closed ? ' (bid was closed)' : ''}`)
            .join(', ')}.`,
          { timeout: 8000 },
        );
      }
      if (duplicates.length) {
        toast('warning', `Possible duplicate: ${duplicates.map((d) => `${d.code} looks like ${d.of.join(', ')}`).join('; ')}. Open it to merge or keep it.`, { timeout: 9000 });
      }
      if (bids.length || threaded.length) reload();
      if (replies.length) toast('success', `New client repl${replies.length === 1 ? 'y' : 'ies'} on ${replies.map((r) => r.code).join(', ')}.`);
      if (!bids.length && !replies.length && !threaded.length) toast('info', `No new emails in ${BIDS_INBOX}.`);
    } catch (err) {
      toast('error', `Sync failed: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  // Automated workload allocation (Managers / TLs): unassigned bids go to whoever has the fewest bids in progress.
  const autoAssign = async () => {
    setAllocating(true);
    try {
      const { assignments } = await biddingApi.autoAssign(currentUser.name);
      if (!assignments.length) toast('info', 'Every open bid is already assigned.');
      else {
        const per = assignments.reduce((m, a) => ({ ...m, [a.owner]: (m[a.owner] || 0) + 1 }), {});
        toast('success', `${assignments.length} bid${assignments.length === 1 ? '' : 's'} allocated: ${Object.entries(per).map(([n, c]) => `${n} ${c}`).join(', ')}.`);
        reload();
      }
    } catch (err) {
      toast('error', `Allocation failed: ${err.message}`);
    } finally {
      setAllocating(false);
    }
  };

  const counts = list.stageCounts || {};
  const newCounts = list.newCounts || {};
  // A dot on each pill that holds new (not yet assigned) bids.
  const stageTabs = BID_STAGES.map((s) => {
    const fresh = newCounts[s.value] || 0;
    return {
      value: s.value,
      label: s.label,
      count: list.loaded ? counts[s.value] ?? 0 : undefined,
      dot: fresh ? 'new' : null,
      dotTitle: `${fresh} new bid${fresh === 1 ? '' : 's'} not assigned yet`,
    };
  });

  return (
    <>
      <PageTitle
        title="Bidding"
        action={
          canEdit ? (
            <div className="d-flex align-items-center flex-wrap dx-bid-title-actions">
              {isManager(currentUser) ? (
                <button
                  type="button"
                  className="btn btn-outline-light dx-create-btn"
                  onClick={autoAssign}
                  disabled={allocating}
                  title="Assign every unassigned bid to the team member with the fewest bids in progress"
                >
                  {allocating ? <ButtonSpinner /> : <Icon name="people" size={18} />}
                  Auto-assign
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-outline-light dx-create-btn"
                onClick={syncEmails}
                disabled={syncing}
                title={`Pull new bid emails and client replies from ${BIDS_INBOX}`}
              >
                {syncing ? <ButtonSpinner /> : <Icon name="refresh" size={18} />}
                Sync Emails
              </button>
              <button type="button" className="btn btn-primary dx-create-btn" onClick={() => navigate(createBidPath())}>
                <Icon name="add" size={18} />
                Create Bid
              </button>
            </div>
          ) : null
        }
      />

      <BiddingNav />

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

      <SurveyTableCard list={list} numbered>
        <table className="table table-sm table-bordered dx-table dx-bid-table mb-0">
          <thead>
            <tr>
              <th scope="col">Bid ID</th>
              <th scope="col">Client &amp; Email Subject</th>
              <th scope="col" style={{ minWidth: 130 }}>
                Assigned To
              </th>
              <th scope="col">Time</th>
              <th scope="col" className="text-center" style={{ minWidth: 226 }}>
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
                  {b.isNew ? <NewBidDot /> : null}
                  <NewReplies count={b.unreadReplies} />
                  {b.projectIds.length ? <div className="dx-bid-subnote font-weight-bold">{b.projectIds.join(', ')}</div> : null}
                  {b.messages > 1 ? <div className="dx-bid-subnote">{b.messages} messages</div> : null}
                  {b.duplicates.length ? (
                    <div className="dx-bid-subnote">
                      <span className="badge badge-warning" title={`Possible duplicate of ${b.duplicates.map((d) => d.code).join(', ')}`}>
                        Possible duplicate
                      </span>
                    </div>
                  ) : null}
                  {b.revisedByClient && b.status !== 'Ordered' ? (
                    <div className="dx-bid-subnote">
                      <span className="badge badge-info" title="A client email may have changed the requirements">
                        Specs revised by client
                      </span>
                    </div>
                  ) : null}
                </td>
                <td className="dx-bid-client-cell">
                  <div className="dx-bid-client">
                    {b.client}
                    <SegmentTags segments={b.segments} />
                  </div>
                  <div className="dx-bid-subject" title={b.subject}>
                    {b.subject}
                  </div>
                  {b.studyTypeLabel ? <div className="dx-bid-subnote">{b.studyTypeLabel}</div> : null}
                  {b.total > 0 ? <div className="dx-bid-subnote">Bid value {formatMoney(b.total, b.currency)}</div> : null}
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
                  {b.acknowledged ? (
                    <AckStatus bid={b} now={now} className="dx-ack-row" />
                  ) : (
                    <AcknowledgeButton bid={b} onSent={list.reload} className="btn btn-outline-primary btn-sm btn-block dx-ack-btn" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </SurveyTableCard>
    </>
  );
}
