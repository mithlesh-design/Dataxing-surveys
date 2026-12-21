import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useNavigate, useParams } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import { RouteTabs } from '../../components/ui/Tabs';
import { ErrorState, Spinner } from '../../components/ui/States';
import Icon from '../../components/Icons';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { useApp } from '../../context/AppContext';
import { SALES_READ_ONLY, canEditBids } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { biddingApi, subscribeToReplies } from '../api/biddingApi';
import BidStatusSelect from '../components/BidStatusSelect';
import { segmentLabel } from '../constants';
import { BIDDING_PATH, bidPath } from '../paths';
import { placeQuote, quoteHtml } from '../quoteEmail';
import { buildReply, isReplyDirty, isUnreadReply } from '../reply';
import { mergeSavedSegments, specsFromBid, validateSpecs } from '../specs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Bid detail workspace: red header, Bid Email / Specs / Project tabs.
 * The Specs draft and the email draft live here so switching tabs keeps them; leaving the bid with either
 * unsaved asks first.
 */
export default function BidWorkspace() {
  const { bidId } = useParams();
  const navigate = useNavigate();
  const { toast, confirm, currentUser } = useApp();
  const [state, setState] = useState({ loading: true, error: '', notFound: false, bid: null });
  const [specsDraft, setSpecsDraft] = useState(null);
  const [savingSpecs, setSavingSpecs] = useState(false);
  const [reply, setReply] = useState(null);
  const lastSaved = useRef(null);
  const base = bidPath(bidId);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: '', notFound: false }));
    try {
      const bid = await biddingApi.get(bidId);
      setState({ loading: false, error: '', notFound: false, bid });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message, notFound: err.status === 404 }));
    }
  }, [bidId]);

  useEffect(() => {
    load();
  }, [load]);

  // Client replies arrive while the bid is open: show them without the loading state (drafts are kept).
  useEffect(
    () =>
      subscribeToReplies(() => {
        biddingApi
          .get(bidId)
          .then((bid) => setState((s) => (s.bid?.id === bid.id ? { ...s, bid } : s)))
          .catch(() => {}); // the next reply or reload catches up
      }),
    [bidId],
  );

  const bid = state.bid;
  const canEdit = canEditBids(currentUser);
  const unread = bid ? bid.thread.filter((m) => isUnreadReply(m, currentUser.name)).length : 0;
  const setBid = useCallback((next) => setState((s) => ({ ...s, bid: next })), []);
  const savedSpecs = useMemo(() => (bid ? specsFromBid(bid) : null), [bid]);

  // Follow the saved specs whenever the draft has no local edits. Segments changed on the Bid details card also go
  // into an edited draft, so saving Specs later does not put the old ones back.
  useEffect(() => {
    if (!savedSpecs) return;
    const prev = lastSaved.current;
    lastSaved.current = savedSpecs;
    setSpecsDraft((draft) => {
      if (!draft || !prev || same(draft, prev)) return savedSpecs;
      return mergeSavedSegments(draft, prev, savedSpecs);
    });
  }, [savedSpecs]);

  const specsDirty = Boolean(specsDraft && savedSpecs) && !same(specsDraft, savedSpecs);
  const replyDirty = isReplyDirty(reply);

  let leaveMessage = 'You have an unsent email draft. Leave and discard it?';
  if (specsDirty) leaveMessage = replyDirty ? 'You have unsaved Specs changes and an unsent email draft. Leave without saving?' : 'You have unsaved changes in Specs. Leave without saving?';
  // No onDiscard: a blocked navigation always leaves this bid, so the workspace unmounts and the drafts go
  // with it. Resetting state there would re-render while the router's transition is still pending and the
  // shared hook would ask a second time.
  const { bypass } = useUnsavedChanges(specsDirty || replyDirty, {
    isAllowed: (path) => path.startsWith(`${base}/`),
    message: leaveMessage,
  });

  // Validates and saves the draft. Resolves { ok, errors? }; the caller shows field errors.
  const saveSpecs = async () => {
    const errors = validateSpecs(specsDraft);
    if (Object.keys(errors).length) return { ok: false, errors };
    setSavingSpecs(true);
    try {
      const saved = await biddingApi.saveSpecs(bid.id, specsDraft, currentUser.name);
      setSpecsDraft(specsFromBid(saved));
      setBid(saved);
      toast('success', `Specs saved for ${saved.code}.`);
      return { ok: true };
    } catch (err) {
      toast('error', `Specs were not saved: ${err.message}`);
      return { ok: false };
    } finally {
      setSavingSpecs(false);
    }
  };

  const discardSpecs = async () => {
    const ok = await confirm({
      title: 'Discard changes?',
      message: 'All unsaved edits in Specs will be reverted to the saved specs.',
      confirmText: 'Discard',
      variant: 'danger',
    });
    if (ok) setSpecsDraft(savedSpecs);
  };

  // "Copy to Email" on Specs: puts the quote into the reply draft (replacing a quote already there) and opens
  // the Bid Email tab.
  const copyQuoteToEmail = () => {
    const quote = quoteHtml(specsDraft);
    if (!quote) {
      toast('warning', 'Select a market and enter its N, plus LOI and IR (or a manual CPI), for at least one target group first.');
      return;
    }
    const draft = reply || buildReply('reply', bid, currentUser.name, specsDraft);
    setReply({ ...draft, body: placeQuote(draft.body, quote) });
    navigate(`${base}/email`);
    toast('success', 'Quote added to the reply draft.');
  };

  if (state.loading && !bid) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Bidding', to: BIDDING_PATH }, { label: 'Loading…' }]} />
        <Spinner className="py-5" label="Loading bid" />
      </>
    );
  }

  if (!bid || !specsDraft) {
    return (
      <>
        <Breadcrumb items={[{ label: 'Bidding', to: BIDDING_PATH }, { label: state.notFound ? 'Not found' : 'Error' }]} />
        {state.notFound ? (
          <div className="card dx-inner-card">
            <div className="card-body text-center py-5">
              <h5>Bid not found</h5>
              <p className="text-muted">It may have been removed, or the link is incorrect.</p>
              <Link to={BIDDING_PATH} className="btn btn-primary rounded-pill px-3">
                Back to Bids Q
              </Link>
            </div>
          </div>
        ) : state.error ? (
          <ErrorState message={state.error} onRetry={load} />
        ) : (
          <Spinner className="py-5" label="Loading bid" />
        )}
      </>
    );
  }

  const tabs = [
    {
      to: 'email',
      label: 'Bid Email',
      count: unread ? `${unread} new` : undefined,
      dot: replyDirty ? 'warning' : null,
      dotTitle: 'Unsent email draft',
    },
    { to: 'specs', label: 'Specs', count: specsDraft.columns.length, dot: specsDirty ? 'warning' : null, dotTitle: 'Unsaved changes' },
    { to: 'project', label: 'Project', count: bid.orderCount || undefined },
  ];

  const context = {
    bid,
    setBid,
    canEdit,
    unread,
    reload: load,
    basePath: base,
    savedSpecs,
    specsDraft,
    setSpecsDraft,
    specsDirty,
    saveSpecs,
    savingSpecs,
    discardSpecs,
    reply,
    setReply,
    copyQuoteToEmail,
    bypass,
  };

  return (
    <>
      <Breadcrumb items={[{ label: 'Bidding', to: BIDDING_PATH }, { label: bid.code }]} />
      <div className="dx-title-wrap">
        <div className="dx-title-card dx-workspace-head">
          <div className="dx-workspace-title">
            <h4 className="dx-title">
              {bid.code}
              {bid.orders.length ? <span className="dx-bid-head-projects">{bid.orders.map((o) => o.projectId).join(', ')}</span> : null}
            </h4>
            <div className="dx-workspace-meta">
              {bid.client} &middot; {segmentLabel(bid.segments)} &middot; Assigned To: {bid.assignedTo || 'Unassigned'} &middot; Received {formatDateTime(bid.receivedAt)}
            </div>
          </div>
          <div className="dx-workspace-actions">
            <BidStatusSelect bid={bid} onChanged={setBid} label="Status" className="dx-head-status" reasonStyle="badge" />
            {canEdit ? (
              <button
                type="button"
                className="btn btn-light btn-sm"
                onClick={() => navigate(`${base}/project`, { state: { focusOrder: Date.now() } })}
              >
                <Icon name="assignment" size={16} className="mr-1" />
                Raise Order
              </button>
            ) : null}
            <button type="button" className="btn btn-light btn-sm" onClick={() => navigate(BIDDING_PATH)}>
              &larr; Back to Bids Q
            </button>
          </div>
        </div>
      </div>
      {canEdit ? null : (
        <div className="alert alert-secondary" role="note">
          {SALES_READ_ONLY} Ask a Manager / TL for changes.
        </div>
      )}
      <RouteTabs items={tabs} label="Bid sections" />
      <div className="dx-tab-panel">
        <Outlet context={context} />
      </div>
    </>
  );
}
