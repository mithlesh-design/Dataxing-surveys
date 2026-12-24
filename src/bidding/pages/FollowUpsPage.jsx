import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icons';
import PageTitle from '../../components/ui/PageTitle';
import { ButtonTabs } from '../../components/ui/Tabs';
import { ErrorState, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { canEditBids } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { biddingApi, subscribeToData, subscribeToReplies } from '../api/biddingApi';
import BiddingNav from '../components/BiddingNav';
import FollowUpModal from '../components/FollowUpModal';
import useNow from '../hooks/useNow';
import { BID_OWNERS, FOLLOW_UP_AFTER_DAYS } from '../constants';
import { formatDuration, formatMoney } from '../format';
import { bidPath } from '../paths';

const DAY = 24 * 60 * 60 * 1000;

// When the next follow-up is due: FOLLOW_UP_AFTER_DAYS after the quote or the last follow-up.
const dueState = (row, now) => {
  if (row.feedback) return { tone: 'done', label: 'Feedback received' };
  const due = new Date(row.lastContactAt).getTime() + FOLLOW_UP_AFTER_DAYS * DAY;
  if (now >= due) return { tone: 'late', label: `Follow-up due (${formatDuration(now - due)} overdue)` };
  return { tone: 'ok', label: `Next follow-up in ${formatDuration(due - now)}` };
};

const PILLS = [
  { value: 'awaiting', label: 'Awaiting feedback' },
  { value: 'due', label: 'Follow-up due' },
  { value: 'feedback', label: 'Feedback received' },
  { value: '', label: 'All submitted' },
];

/**
 * Follow-up Tracker (point 11): quotes submitted to the client, whether their feedback is awaited or came in, the
 * follow-ups sent so far and when the next one is due, with Follow-up 1 / 2 from the templates.
 */
export default function FollowUpsPage() {
  const { currentUser } = useApp();
  const now = useNow(60000);
  const canEdit = canEditBids(currentUser);
  const [state, setState] = useState({ loading: true, error: '', rows: [] });
  const [pill, setPill] = useState('awaiting');
  const [owner, setOwner] = useState('');
  const [open, setOpen] = useState(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setState((s) => ({ ...s, loading: true, error: '' }));
      try {
        setState({ loading: false, error: '', rows: await biddingApi.followUpList(currentUser.name) });
      } catch (err) {
        setState((s) => ({ ...s, loading: false, error: err.message }));
      }
    },
    [currentUser.name],
  );

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => subscribeToReplies(() => load(true)), [load]);
  useEffect(() => subscribeToData(() => load(true)), [load]);

  const scoped = state.rows.filter((r) => !owner || r.owner === owner);
  const test = {
    awaiting: (r) => !r.feedback,
    due: (r) => dueState(r, now).tone === 'late',
    feedback: (r) => r.feedback,
    '': () => true,
  };
  const rows = scoped.filter(test[pill]);
  const tabs = PILLS.map((p) => ({ ...p, count: state.loading ? undefined : scoped.filter(test[p.value]).length }));

  return (
    <>
      <PageTitle title="Bidding" />
      <BiddingNav />
      <div className="card dx-inner-card mb-3">
        <div className="card-body py-3 d-flex flex-wrap align-items-end justify-content-between">
          <div>
            <h6 className="dx-section-title mb-1">Follow-up Tracker</h6>
            <small className="text-muted">
              Quotes submitted to the client. A follow-up is due {FOLLOW_UP_AFTER_DAYS} days after the quote or the last follow-up while the client&rsquo;s
              feedback is awaited.
            </small>
          </div>
          <div>
            <label htmlFor="fu-owner" className="dx-mini-label d-block mb-0">
              Assigned To
            </label>
            <select id="fu-owner" className="form-control form-control-sm" value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Everyone</option>
              {BID_OWNERS.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <ButtonTabs items={tabs} value={pill} onChange={setPill} label="Follow-up stage" />
      <div className="card dx-inner-card">
        <div className="card-body p-0">
          {state.error ? (
            <div className="p-3">
              <ErrorState message={state.error} onRetry={() => load()} />
            </div>
          ) : state.loading ? (
            <Spinner className="py-5" label="Loading submitted quotes" />
          ) : !rows.length ? (
            <p className="text-muted text-center py-5 mb-0">No quote here.</p>
          ) : (
            <div className="table-responsive">
              <table className="table table-sm table-bordered dx-table mb-0 dx-fu-table">
                <thead>
                  <tr>
                    <th scope="col">Bid ID</th>
                    <th scope="col">Client &amp; subject</th>
                    <th scope="col">Assigned To</th>
                    <th scope="col">Quote sent</th>
                    <th scope="col">Follow-ups</th>
                    <th scope="col">Client feedback</th>
                    <th scope="col" className="text-center">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const due = dueState(r, now);
                    return (
                      <tr key={r.id}>
                        <td className="dx-name-cell">
                          <Link to={bidPath(r.id, 'email')} className="dx-link-btn dx-bid-code">
                            <Icon name="mail" size={16} />
                            {r.code}
                          </Link>
                          {r.unreadReplies ? <span className="badge badge-danger ml-1">{r.unreadReplies} new</span> : null}
                        </td>
                        <td>
                          <div className="dx-bid-client">{r.client}</div>
                          <div className="dx-bid-subject" title={r.subject}>
                            {r.subject}
                          </div>
                          {Number.isFinite(r.total) ? <div className="dx-bid-subnote">Quoted {formatMoney(r.total, r.currency)}</div> : null}
                        </td>
                        <td>{r.owner || 'Unassigned'}</td>
                        <td className="text-nowrap">
                          {formatDateTime(r.quotedAt)}
                          <div className="dx-bid-subnote">{formatDuration(now - new Date(r.quotedAt).getTime())} ago</div>
                        </td>
                        <td className="text-nowrap">
                          {r.followUps ? (
                            <>
                              {r.followUps} sent
                              <div className="dx-bid-subnote">last {formatDateTime(r.lastFollowUpAt)}</div>
                            </>
                          ) : (
                            <span className="text-muted">None yet</span>
                          )}
                        </td>
                        <td>
                          <span className={`dx-bid-tat dx-bid-tat-${due.tone === 'done' ? 'done' : due.tone === 'late' ? 'late' : 'ok'}`}>{due.label}</span>
                          {r.lastClientAt ? <div className="dx-bid-subnote">Last client email {formatDateTime(r.lastClientAt)}</div> : null}
                        </td>
                        <td className="text-center">
                          {r.feedback ? (
                            <Link to={bidPath(r.id, 'email')} className="btn btn-outline-secondary btn-sm">
                              Open Thread
                            </Link>
                          ) : canEdit ? (
                            <button type="button" className={`btn btn-sm ${due.tone === 'late' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setOpen(r)}>
                              Follow Up
                            </button>
                          ) : (
                            <span className="text-muted small">Read-only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {open ? (
        <FollowUpModal
          row={open}
          onClose={() => setOpen(null)}
          onSent={() => {
            setOpen(null);
            load(true);
          }}
        />
      ) : null}
    </>
  );
}
