import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import { RouteTabs } from '../../components/ui/Tabs';
import { ErrorState, Spinner } from '../../components/ui/States';
import Icon from '../../components/Icons';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { useApp } from '../../context/AppContext';
import { SALES_READ_ONLY, canEditBids } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { ConflictError, biddingApi, subscribeToData, subscribeToReplies } from '../api/biddingApi';
import BidStatusSelect from '../components/BidStatusSelect';
import { AckStatus, AcknowledgeButton } from '../components/Acknowledge';
import ReopenBidModal from '../components/ReopenBid';
import { AssignGate, DuplicateAlert, PresenceAlert, RevisedAlert, SpecsConflictModal } from '../components/WorkspaceAlerts';
import useNow from '../hooks/useNow';
import usePresence from '../presence';
import { ASSIGN_FIRST, BID_STATUS, isClosedBid, segmentLabel } from '../constants';
import { BIDDING_PATH, bidPath } from '../paths';
import { noQuoteMessage, placeQuote } from '../quoteEmail';
import { bidQuoteHtml, buildReply, isReplyDirty, isUnreadReply } from '../reply';
import { mergeSavedSegments, specsFromBid, validateSpecs } from '../specs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const CLOSED_TAB_TITLE = `Closed: the bid is ${BID_STATUS.CLOSED}, so its workflow has stopped`;

// In place of the Specs / Project tab of a bid nobody is assigned to (point 4: assignment comes first).
function UnassignedStep({ step, emailPath }) {
  return (
    <div className="card dx-inner-card">
      <div className="card-body text-center py-5">
        <h5>{step === 'project' ? 'Project' : 'Specs'} opens once the bid is assigned</h5>
        <p className="text-muted mb-4">{ASSIGN_FIRST}</p>
        <Link to={emailPath} className="btn btn-primary rounded-pill px-3">
          Go to Bid Email
        </Link>
      </div>
    </div>
  );
}

// In place of the Specs / Project tab of a bid marked Bid Lost / Rejected / Passed.
function ClosedStep({ bid, step, emailPath, canEdit }) {
  return (
    <div className="card dx-inner-card">
      <div className="card-body text-center py-5">
        <h5>{step === 'project' ? 'Project' : 'Specs'} is closed for this bid</h5>
        <p className="text-muted mb-4">
          {bid.code} is <strong>{BID_STATUS.CLOSED}</strong>
          {bid.statusReason ? ` (${bid.statusReason})` : ''}, so its workflow stopped here. No specifications, pricing or orders are needed, and no
          order or project can be created from it.
          {canEdit ? ' To continue the bid (e.g. the client revised the targeting or specs), reopen it.' : ''}
        </p>
        <Link to={emailPath} className="btn btn-primary rounded-pill px-3">
          Go to Bid Email
        </Link>
      </div>
    </div>
  );
}

/**
 * Bid detail workspace: red header, Bid Email / Specs / Project tabs.
 * The Specs draft and the email draft live here so switching tabs keeps them; leaving the bid with either
 * unsaved asks first.
 */
export default function BidWorkspace() {
  const { bidId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast, confirm, currentUser } = useApp();
  const [state, setState] = useState({ loading: true, error: '', notFound: false, bid: null });
  const [specsDraft, setSpecsDraft] = useState(null);
  const [savingSpecs, setSavingSpecs] = useState(false);
  const [reply, setReply] = useState(null);
  const [conflict, setConflict] = useState(null);
  const [resolving, setResolving] = useState(false);
  const [reopening, setReopening] = useState(false);
  const lastSaved = useRef(null);
  // The specs revision the draft started from: a save from an older one is a conflict (someone saved meanwhile).
  const baseRev = useRef(null);
  const now = useNow();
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

  // Client replies arrive, or someone else changes the bid in another tab, while the bid is open: show it without the
  // loading state (drafts are kept).
  useEffect(() => {
    const refresh = () => {
      biddingApi
        .get(bidId)
        .then((bid) => setState((s) => (s.bid?.id === bid.id ? { ...s, bid } : s)))
        .catch(() => {}); // the next change or reload catches up
    };
    const stopReplies = subscribeToReplies(refresh);
    const stopData = subscribeToData(refresh);
    return () => {
      stopReplies();
      stopData();
    };
  }, [bidId]);

  const bid = state.bid;
  const canEdit = canEditBids(currentUser);
  const unread = bid ? bid.thread.filter((m) => isUnreadReply(m, currentUser.name)).length : 0;
  // The results of this user's own actions. A specs change they made themselves (e.g. segments on the Bid details
  // card) moves the base revision on, so it is not taken for someone else's.
  const setBid = useCallback(
    (next) => {
      if (baseRev.current !== null && next.specsSavedBy === currentUser.name && next.specsRev === baseRev.current + 1) baseRev.current = next.specsRev;
      setState((s) => ({ ...s, bid: next }));
    },
    [currentUser.name],
  );
  const savedSpecs = useMemo(() => (bid ? specsFromBid(bid) : null), [bid]);

  // Follow the saved specs whenever the draft has no local edits. Segments changed on the Bid details card also go
  // into an edited draft, so saving Specs later does not put the old ones back.
  useEffect(() => {
    if (!savedSpecs) return;
    const prev = lastSaved.current;
    lastSaved.current = savedSpecs;
    setSpecsDraft((draft) => {
      if (!draft || !prev || same(draft, prev)) {
        baseRev.current = bid?.specsRev || 0;
        return savedSpecs;
      }
      return mergeSavedSegments(draft, prev, savedSpecs);
    });
  }, [savedSpecs]); // eslint-disable-line react-hooks/exhaustive-deps

  const closed = isClosedBid(bid);
  // A closed bid's Specs cannot be saved, so an unsaved draft no longer holds anyone on the page (it comes back if
  // the bid is reopened).
  const specsDirty = !closed && Boolean(specsDraft && savedSpecs) && !same(specsDraft, savedSpecs);
  const replyDirty = isReplyDirty(reply);
  const step = location.pathname.split('/').pop();
  // Conflict alerts: who else has this bid open, and whether they are editing it.
  const others = usePresence(bid ? `bid:${bid.id}` : null, currentUser.name, step, specsDirty || replyDirty);
  // Someone saved the specs while this draft was being edited.
  const specsStale = specsDirty && baseRev.current !== null && (bid?.specsRev || 0) !== baseRev.current;

  let leaveMessage = 'You have an unsent email draft. Leave and discard it?';
  if (specsDirty) leaveMessage = replyDirty ? 'You have unsaved Specs changes and an unsent email draft. Leave without saving?' : 'You have unsaved changes in Specs. Leave without saving?';
  // No onDiscard: a blocked navigation always leaves this bid, so the workspace unmounts and the drafts go
  // with it. Resetting state there would re-render while the router's transition is still pending and the
  // shared hook would ask a second time.
  const { bypass } = useUnsavedChanges(specsDirty || replyDirty, {
    isAllowed: (path) => path.startsWith(`${base}/`),
    message: leaveMessage,
  });

  // Validates and saves the draft. Resolves { ok, errors? }; the caller shows field errors. When someone else saved
  // the specs meanwhile, the conflict dialog asks which version to keep.
  const saveSpecs = async ({ force = false } = {}) => {
    const errors = validateSpecs(specsDraft);
    if (Object.keys(errors).length) return { ok: false, errors };
    setSavingSpecs(true);
    try {
      const saved = await biddingApi.saveSpecs(bid.id, specsDraft, currentUser.name, { baseRev: baseRev.current ?? undefined, force });
      baseRev.current = saved.specsRev;
      lastSaved.current = specsFromBid(saved);
      setSpecsDraft(specsFromBid(saved));
      setState((s) => ({ ...s, bid: saved }));
      toast('success', `Specs saved for ${saved.code}.`);
      return { ok: true };
    } catch (err) {
      if (err instanceof ConflictError || err.code === 'conflict') {
        setConflict({ message: err.message });
        return { ok: false, conflict: true };
      }
      toast('error', `Specs were not saved: ${err.message}`);
      return { ok: false };
    } finally {
      setSavingSpecs(false);
    }
  };

  const overwriteSpecs = async () => {
    setResolving(true);
    const result = await saveSpecs({ force: true });
    setResolving(false);
    if (result.ok || !result.conflict) setConflict(null);
  };

  const loadLatestSpecs = async () => {
    setResolving(true);
    try {
      const latest = await biddingApi.get(bid.id);
      baseRev.current = latest.specsRev;
      lastSaved.current = specsFromBid(latest);
      setSpecsDraft(specsFromBid(latest));
      setState((s) => ({ ...s, bid: latest }));
      setConflict(null);
      toast('info', 'The latest specs were loaded. Your unsaved changes were discarded.');
    } catch (err) {
      toast('error', `The latest specs could not be loaded: ${err.message}`);
    } finally {
      setResolving(false);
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
    const quote = bidQuoteHtml(specsDraft, bid);
    if (!quote) {
      toast('warning', noQuoteMessage(specsDraft));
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

  const unassigned = !bid.assignedTo;
  const lockTitle = closed ? CLOSED_TAB_TITLE : ASSIGN_FIRST;
  const tabs = [
    {
      to: 'email',
      label: 'Bid Email',
      count: unread ? `${unread} new` : undefined,
      dot: replyDirty ? 'warning' : null,
      dotTitle: 'Unsent email draft',
    },
    {
      to: 'specs',
      label: 'Specs',
      count: specsDraft.columns.length,
      dot: specsDirty ? 'warning' : null,
      dotTitle: 'Unsaved changes',
      disabled: closed || unassigned,
      disabledTitle: lockTitle,
    },
    { to: 'project', label: 'Project', count: bid.orderCount || undefined, disabled: closed || unassigned, disabledTitle: lockTitle },
  ];
  const stepClosed = closed && (step === 'specs' || step === 'project');
  const stepUnassigned = !closed && unassigned && (step === 'specs' || step === 'project');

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
    unassigned,
    specsStale,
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
              {bid.client} &middot; {segmentLabel(bid.segments)} &middot; Study Type: {bid.studyTypeLabel || 'not selected'} &middot; Assigned To:{' '}
              {bid.assignedTo || 'Unassigned'} &middot; Received {formatDateTime(bid.receivedAt)}
            </div>
          </div>
          <div className="dx-workspace-actions">
            <BidStatusSelect bid={bid} onChanged={setBid} label="Status" className="dx-head-status" reasonStyle="badge" />
            {bid.acknowledgements?.length ? (
              <AckStatus bid={bid} now={now} className="dx-ack-head" />
            ) : (
              <AcknowledgeButton bid={bid} onSent={setBid} className="btn btn-light btn-sm" />
            )}
            {canEdit && !closed && !unassigned ? (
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
      <PresenceAlert others={others} what={bid.code} />
      {specsStale ? (
        <div className="alert alert-warning" role="alert">
          <strong>The specs changed while you were editing.</strong> {bid.specsSavedBy || 'Someone'} saved them at {formatDateTime(bid.specsSavedAt)}. When you
          save, you can keep your version or load theirs.
        </div>
      ) : null}
      {unassigned && !closed ? <AssignGate bid={bid} onChanged={setBid} /> : null}
      <DuplicateAlert bid={bid} onChanged={setBid} canEdit={canEdit} />
      {!closed ? <RevisedAlert bid={bid} specsPath={`${base}/specs`} /> : null}
      {closed ? (
        <div className={`alert ${bid.clientWroteAfterClosure ? 'alert-warning' : 'alert-secondary'} dx-bid-closed-note d-flex align-items-center justify-content-between flex-wrap`} role="status">
          <div>
            <strong>Workflow stopped.</strong> {bid.code} is {BID_STATUS.CLOSED}
            {bid.statusReason ? ` (${bid.statusReason})` : ''}
            {bid.closedAt ? ` since ${formatDateTime(bid.closedAt)}${bid.closedBy ? ` by ${bid.closedBy}` : ''}` : ''}. Specs, Project, orders and
            projects are closed. The Bid Email tab and the bid&rsquo;s history stay available.
            {bid.clientWroteAfterClosure ? (
              <div className="mt-1">
                <strong>The client wrote after the bid was closed</strong>, possibly with revised targeting or specs. Reopen the bid to quote again on the
                same thread.
              </div>
            ) : null}
          </div>
          {canEdit ? (
            <button type="button" className="btn btn-primary btn-sm ml-2" onClick={() => setReopening(true)}>
              Reopen Bid
            </button>
          ) : null}
        </div>
      ) : null}
      <RouteTabs items={tabs} label="Bid sections" />
      <div className="dx-tab-panel">
        {stepClosed ? (
          <ClosedStep bid={bid} step={step} emailPath={`${base}/email`} canEdit={canEdit} />
        ) : stepUnassigned ? (
          <UnassignedStep step={step} emailPath={`${base}/email`} />
        ) : (
          <Outlet context={context} />
        )}
      </div>
      <SpecsConflictModal conflict={conflict} busy={resolving} onClose={() => setConflict(null)} onOverwrite={overwriteSpecs} onLoadLatest={loadLatestSpecs} />
      {reopening ? (
        <ReopenBidModal
          bid={bid}
          onClose={() => setReopening(false)}
          onSaved={(saved) => {
            setReopening(false);
            setBid(saved);
          }}
        />
      ) : null}
    </>
  );
}
