import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../api/biddingApi';
import { BID_STATUS, BIDS_INBOX } from '../constants';
import { closingEmail } from '../reply';
import { closedReasonGroups, isLostReason, reasonPhrase, templateSections } from '../templates';
import { templatesPath } from '../paths';
import EmailFrame, { MailMeta } from './EmailFrame';
import TemplateMessage, { hasTemplateErrors } from './TemplateMessage';

export const OTHER_REASON = '__other';
// The reasons offered now: the Lost reasons and the pass reasons (editable on Bidding > Templates).
const knownReasons = () => closedReasonGroups().flatMap((g) => g.reasons);

// Quick-pick state for a reason: { choice, other }, starting from `initial` (a reason already given) or the first
// pass reason (the most common case: we pass on the request).
export const reasonState = (initial) => {
  const known = knownReasons();
  if (!initial) return { choice: closedReasonGroups()[1].reasons[0] || known[0], other: '' };
  return known.includes(initial) ? { choice: initial, other: '' } : { choice: OTHER_REASON, other: initial };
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
      {closedReasonGroups().map((g) => (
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
 * Marks a bid Bid Lost / Rejected / Passed: asks for the reason and can email the client on the bid's thread that
 * we are unable to proceed (the Lost / Pass template of Template_DX; the preview is the email as sent). The email is
 * ticked by default for a pass reason (we decline) and not for a Lost reason (the client went elsewhere). The words
 * after "due to" and the message can be edited for this email. The bid's workflow stops there.
 * `bid` can be a Bids Q row: the full bid is loaded for the email. `onSaved(bid)` gets the saved bid.
 */
export default function CloseBidModal({ bid, onClose, onSaved }) {
  const { toast, currentUser } = useApp();
  const [full, setFull] = useState(bid.thread ? bid : null);
  const [loadError, setLoadError] = useState('');
  const [reason, setReason] = useState(() => reasonState(''));
  const [notify, setNotify] = useState(() => !isLostReason(reasonOf(reasonState(''))));
  const [notifyTouched, setNotifyTouched] = useState(false);
  const [phrase, setPhrase] = useState(() => reasonPhrase(reasonOf(reasonState(''))));
  const [phraseTouched, setPhraseTouched] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sections, setSections] = useState(() => templateSections('closing'));
  const [messageErrors, setMessageErrors] = useState({});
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
  const changeReason = (next) => {
    setReason(next);
    const r = reasonOf(next);
    if (!notifyTouched) setNotify(!isLostReason(r));
    if (!phraseTouched) setPhrase(reasonPhrase(r));
  };
  const email = full ? closingEmail(full, currentUser.name, { reason: why, phrase, sections }) : null;
  const messageInvalid = notify && (hasTemplateErrors(messageErrors) || !phrase.trim());
  const openOrders = full ? full.orders.filter((o) => !o.project).map((o) => o.projectId) : [];
  const contact = bid.contactName || bid.contactEmail || 'the client';

  const save = async () => {
    if (!why || (notify && (!email || messageInvalid))) return;
    setSaving(true);
    setError('');
    try {
      const saved = await biddingApi.setStatus(bid.id, BID_STATUS.CLOSED, why, currentUser.name, { notifyClient: notify, phrase, sections });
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
            <button type="button" className="btn btn-danger" onClick={save} disabled={saving || !why || (notify && (!email || messageInvalid))}>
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
        <ReasonChoices name="close-reason" value={reason} onChange={changeReason} disabled={saving} />
        <small className="text-muted d-block mt-1">
          The pass reasons and their wording can be changed on <Link to={templatesPath()}>Bidding &rsaquo; Templates</Link>.
        </small>
      </fieldset>

      <div className="custom-control custom-checkbox mb-2">
        <input
          type="checkbox"
          className="custom-control-input"
          id="close-notify"
          checked={notify}
          onChange={(e) => {
            setNotify(e.target.checked);
            setNotifyTouched(true);
          }}
          disabled={saving}
        />
        <label className="custom-control-label" htmlFor="close-notify">
          Email {contact} that we are unable to proceed (Lost / Pass email)
        </label>
        {isLostReason(why) && !notify ? <small className="text-muted d-block">Not sent by default for a Lost reason: the client chose another option.</small> : null}
      </div>

      {notify ? (
        <div className="form-group">
          <label htmlFor="close-phrase" className="dx-mini-label">
            Reason as written in the email: &ldquo;&hellip;unable to offer meaningful support for this project due to <em>[reason]</em>&rdquo;
          </label>
          <input
            id="close-phrase"
            className={`form-control form-control-sm ${phrase.trim() ? '' : 'is-invalid'}`}
            maxLength={120}
            value={phrase}
            onChange={(e) => {
              setPhrase(e.target.value);
              setPhraseTouched(true);
            }}
            disabled={saving}
          />
          {phrase.trim() ? null : <div className="invalid-feedback">Say why, in the words the client will read.</div>}
          <button type="button" className="btn btn-link btn-sm px-0" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            {editing ? 'Hide the message editor' : 'Edit the message for this email'}
          </button>
          {editing ? (
            <TemplateMessage
              templateKey="closing"
              initial={sections}
              idPrefix="close-msg"
              disabled={saving}
              onChange={(next, errs) => {
                setSections(next);
                setMessageErrors(errs);
              }}
            />
          ) : null}
        </div>
      ) : null}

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
