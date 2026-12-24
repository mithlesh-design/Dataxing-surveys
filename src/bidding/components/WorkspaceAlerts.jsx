import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { canAssignBid } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { ASSIGN_FIRST } from '../constants';
import { bidPath } from '../paths';
import AssigneeSelect from './AssigneeSelect';

/** Point 4 of the client feedback: nothing can be done on a bid before it is assigned. */
export function AssignGate({ bid, onChanged }) {
  const { currentUser } = useApp();
  const canAssign = canAssignBid(currentUser, bid);
  return (
    <div className="alert alert-warning dx-bid-gate" role="alert">
      <div className="dx-bid-gate-text">
        <strong>Assignment required.</strong> {ASSIGN_FIRST} Specs, Project, emails, the acknowledgement and the status open once it has an owner.
      </div>
      {canAssign ? (
        <div className="dx-bid-gate-action">
          <label htmlFor="gate-owner" className="dx-mini-label mb-0 mr-2">
            Assign to
          </label>
          <AssigneeSelect id="gate-owner" bid={bid} onChanged={onChanged} />
        </div>
      ) : (
        <div className="small">Ask a Manager / TL or Sales to assign it.</div>
      )}
    </div>
  );
}

const activityText = (o) => {
  if (o.editing) return `editing ${o.activity === 'specs' ? 'the Specs' : o.activity === 'email' ? 'an email' : o.activity === 'order' ? 'the order' : 'it'}`;
  return `viewing ${o.activity === 'specs' ? 'the Specs' : o.activity === 'project' ? 'the Project tab' : o.activity === 'order' ? 'the order' : 'it'}`;
};

/**
 * Conflict alert (point 7): who else has the same bid or order open, and whether they are editing it. `others` comes
 * from usePresence. `what` names the record ("this bid", "DXD-1234").
 */
export function PresenceAlert({ others, what = 'this bid' }) {
  if (!others.length) return null;
  const editing = others.filter((o) => o.editing);
  const names = (list) => list.map((o) => `${o.sameUser ? `${o.name} (you, in another tab)` : o.name}`).join(', ');
  return (
    <div className={`alert ${editing.length ? 'alert-danger' : 'alert-info'} dx-presence-alert`} role="status" aria-live="polite">
      <span className="dx-presence-dot" aria-hidden="true" />
      {editing.length ? (
        <>
          <strong>Edit conflict risk:</strong> {names(editing)} {editing.length === 1 ? 'is' : 'are'} {activityText(editing[0])} of {what} right now. If you both save, the
          second save is stopped and you can choose which changes to keep.
        </>
      ) : (
        <>
          {names(others)} {others.length === 1 ? 'also has' : 'also have'} {what} open ({others.map(activityText).join(', ')}).
        </>
      )}
    </div>
  );
}

/** Duplicate bid detection (point 10): the bid looks like an opportunity already registered. */
export function DuplicateAlert({ bid, onChanged, canEdit }) {
  const navigate = useNavigate();
  const { toast, confirm, currentUser } = useApp();
  const [busy, setBusy] = useState('');
  if (!bid.duplicates?.length) return null;

  const dismiss = async (d) => {
    setBusy(d.id);
    try {
      onChanged(await biddingApi.dismissDuplicate(bid.id, d.id, currentUser.name));
      toast('success', `${bid.code} is kept as a separate bid.`);
    } catch (err) {
      toast('error', err.message);
    } finally {
      setBusy('');
    }
  };

  const merge = async (d) => {
    const ok = await confirm({
      title: `Merge ${bid.code} into ${d.code}?`,
      message: (
        <>
          The emails and notes of <strong>{bid.code}</strong> move to the thread of <strong>{d.code}</strong>, and {bid.code} is removed. Use this when both
          are the same client opportunity.
        </>
      ),
      confirmText: 'Merge',
      variant: 'danger',
    });
    if (!ok) return;
    setBusy(d.id);
    try {
      await biddingApi.mergeDuplicate(bid.id, d.id, currentUser.name);
      toast('success', `${bid.code} was merged into ${d.code}.`);
      navigate(bidPath(d.id, 'email'));
    } catch (err) {
      toast('error', err.message);
      setBusy('');
    }
  };

  return (
    <div className="alert alert-warning dx-dup-alert" role="alert">
      <strong>Possible duplicate.</strong> This request looks like {bid.duplicates.length === 1 ? 'an opportunity' : 'opportunities'} already registered for the same
      client:
      <ul className="mb-0 mt-2 pl-3">
        {bid.duplicates.map((d) => (
          <li key={d.id} className="dx-dup-item">
            <Link to={bidPath(d.id, 'email')} className="alert-link">
              {d.code}
            </Link>{' '}
            &middot; {d.subject} &middot; {d.status} &middot; received {formatDateTime(d.receivedAt)}
            {canEdit ? (
              <span className="dx-dup-actions">
                <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => merge(d)} disabled={Boolean(busy)}>
                  {busy === d.id ? <ButtonSpinner /> : null}
                  Merge into {d.code}
                </button>
                <button type="button" className="btn btn-sm btn-light" onClick={() => dismiss(d)} disabled={Boolean(busy)}>
                  Not a duplicate
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A client email on the thread may have changed the requirements since the specs were saved. */
export function RevisedAlert({ bid, specsPath }) {
  if (!bid.revisedByClient) return null;
  const last = bid.thread.filter((m) => m.revision).pop();
  return (
    <div className="alert alert-info dx-revised-alert" role="status">
      <strong>Requirement update from the client.</strong> {last?.from?.name || 'The client'} wrote on {formatDateTime(last?.at)} with what looks like
      revised specs. Update this bid&rsquo;s{' '}
      <Link to={specsPath} className="alert-link">
        Specs
      </Link>{' '}
      and re-quote on the same thread: no new bid is needed.
    </div>
  );
}

/**
 * Someone saved the specs while the user was editing them: keep the user's changes (overwrite theirs) or load the
 * latest specs (discard the user's changes).
 */
export function SpecsConflictModal({ conflict, onOverwrite, onLoadLatest, onClose, busy }) {
  if (!conflict) return null;
  return (
    <Modal
      show
      onClose={busy ? undefined : onClose}
      title="Someone else saved these specs"
      footer={
        <>
          <button type="button" className="btn btn-light" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-outline-primary" onClick={onLoadLatest} disabled={busy}>
            Load their version
          </button>
          <button type="button" className="btn btn-danger" onClick={onOverwrite} disabled={busy}>
            {busy ? <ButtonSpinner /> : null}
            Overwrite with mine
          </button>
        </>
      }
    >
      <p className="mb-2">{conflict.message}</p>
      <p className="small text-muted mb-0">
        <strong>Load their version</strong> discards your unsaved changes. <strong>Overwrite with mine</strong> saves your draft over theirs (their changes are
        lost, and the overwrite is logged).
      </p>
    </Modal>
  );
}
