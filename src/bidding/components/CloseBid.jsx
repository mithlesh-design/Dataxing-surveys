import { useEffect, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../api/biddingApi';
import { BID_STATUS, BIDS_INBOX, CLOSED_REASON_GROUPS } from '../constants';
import { closingEmail } from '../reply';
import EmailFrame, { MailMeta } from './EmailFrame';

export const OTHER_REASON = '__other';
const KNOWN = CLOSED_REASON_GROUPS.flatMap((g) => g.reasons);

// Quick-pick state for a reason: { choice, other }, starting from `initial` (a reason already given) or the first one.
export const reasonState = (initial) => {
  if (!initial) return { choice: KNOWN[0], other: '' };
  return KNOWN.includes(initial) ? { choice: initial, other: '' } : { choice: OTHER_REASON, other: initial };
};
export const reasonOf = ({ choice, other }) => (choice === OTHER_REASON ? other.trim() : choice);

/** Reasons for Bid Lost / Rejected / Passed, as radios in their groups (Lost, Rejected / Passed) plus "Other…". */
export function ReasonChoices({ name, value, onChange, disabled = false, autoFocusOther = true }) {
  const radio = (opt, label) => {
    const id = `${name}-${opt.replace(/[^a-z0-9]+/gi, '-')}`;
    return (
      <div className="dx-radio" key={opt}>
        <input id={id} type="radio" name={name} checked={value.choice === opt} onChange={() => onChange({ ...value, choice: opt })} disabled={disabled} />
        <label htmlFor={id}>{label}</label>
      </div>
    );
  };
  return (
    <div className="dx-close-reasons">
      {CLOSED_REASON_GROUPS.map((g) => (
        <div key={g.label} className="dx-close-reason-group" role="radiogroup" aria-label={g.label}>
          <div className="dx-close-reason-head">{g.label}</div>
          {g.reasons.map((r) => radio(r, r))}
        </div>
      ))}
      <div className="dx-close-reason-group">
        {radio(OTHER_REASON, 'Other…')}
        {value.choice === OTHER_REASON ? (
          <input
            className="form-control form-control-sm mt-1"
            placeholder="Type the reason"
            maxLength={60}
            value={value.other}
            onChange={(e) => onChange({ ...value, other: e.target.value })}
            aria-label="Other reason"
            disabled={disabled}
            autoFocus={autoFocusOther}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Marks a bid Bid Lost / Rejected / Passed: asks for the reason and, ticked by default, emails the client on the bid's
 * thread that we are unable to proceed (the preview is the email as sent). The bid's workflow stops there.
 * `bid` can be a Bids Q row: the full bid is loaded for the email. `onSaved(bid)` gets the saved bid.
 */
export default function CloseBidModal({ bid, onClose, onSaved }) {
  const { toast, currentUser } = useApp();
  const [full, setFull] = useState(bid.thread ? bid : null);
  const [loadError, setLoadError] = useState('');
  const [reason, setReason] = useState(() => reasonState(''));
  const [notify, setNotify] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (full) return undefined;
    let live = true;
    biddingApi
      .get(bid.id)
      .then((b) => live && setFull(b))
      .catch((err) => live && setLoadError(err.message));
    return () => {
      live = false;
    };
  }, [bid.id, full]);

  const why = reasonOf(reason);
  const email = full ? closingEmail(full, currentUser.name) : null;
  const openOrders = full ? full.orders.filter((o) => !o.project).map((o) => o.projectId) : [];
  const contact = bid.contactName || bid.contactEmail || 'the client';

  const save = async () => {
    if (!why || (notify && !email)) return;
    setSaving(true);
    setError('');
    try {
      const saved = await biddingApi.setStatus(bid.id, BID_STATUS.CLOSED, why, currentUser.name, { notifyClient: notify });
      toast(
        'success',
        `${bid.code} is now ${BID_STATUS.CLOSED} (${why}).${notify ? ` ${contact} was emailed that we are unable to proceed.` : ''}`,
      );
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      show
      onClose={saving ? undefined : onClose}
      closeOnBackdrop={!saving}
      size="lg"
      title={`Mark ${bid.code} as ${BID_STATUS.CLOSED}`}
      footer={
        <div className="d-flex w-100 justify-content-between align-items-center flex-wrap">
          <small className="text-muted">{notify ? `The email is sent from ${BIDS_INBOX} on the bid’s thread.` : 'The client is not emailed.'}</small>
          <div>
            <button type="button" className="btn btn-light mr-2" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={save} disabled={saving || !why || (notify && !email)}>
              {saving ? <ButtonSpinner /> : null}
              {notify ? 'Mark & Email Client' : `Mark as ${BID_STATUS.CLOSED}`}
            </button>
          </div>
        </div>
      }
    >
      <p className="small mb-3">
        The bid stops at its current stage: <strong>Specs, Project, orders and projects are closed</strong>, and no specifications or pricing are
        needed. The Bid Email tab and the bid&rsquo;s history stay available.
        {openOrders.length ? ` Order${openOrders.length === 1 ? '' : 's'} ${openOrders.join(', ')} can no longer be turned into a project.` : ''}
      </p>

      <fieldset className="mb-3">
        <legend className="dx-ack-legend">Reason</legend>
        <ReasonChoices name="close-reason" value={reason} onChange={setReason} disabled={saving} />
      </fieldset>

      <div className="custom-control custom-checkbox mb-2">
        <input type="checkbox" className="custom-control-input" id="close-notify" checked={notify} onChange={(e) => setNotify(e.target.checked)} disabled={saving} />
        <label className="custom-control-label" htmlFor="close-notify">
          Email {contact} that we are unable to proceed
        </label>
      </div>

      {notify ? (
        loadError ? (
          <div className="alert alert-danger small" role="alert">
            The bid could not be loaded: {loadError}
          </div>
        ) : !email ? (
          <Spinner className="py-4" label="Loading the bid" />
        ) : (
          <div className="dx-bid-preview">
            <MailMeta email={email} />
            <EmailFrame html={email.html} title="Closing email preview" />
          </div>
        )
      ) : null}

      {error ? (
        <div className="alert alert-danger small mt-3 mb-0" role="alert">
          The status was not changed: {error}
        </div>
      ) : null}
    </Modal>
  );
}
