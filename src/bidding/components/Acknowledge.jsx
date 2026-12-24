import { useEffect, useState } from 'react';
import Icon from '../../components/Icons';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { canEditBids } from '../../data/users';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { lastInbound } from '../reply';
import {
  ACK_CUSTOM,
  ACK_PRESETS,
  ACK_UNITS,
  DEFAULT_ACK_PRESET,
  ackDuration,
  ackProgress,
  ackTemplateKey,
  acknowledgementEmail,
  acknowledgementsOf,
  canAcknowledge,
  durationLabel,
} from '../acknowledgement';
import { ASSIGN_FIRST, BIDS_INBOX } from '../constants';
import useNow from '../hooks/useNow';
import { templateSections } from '../templates';
import EmailFrame, { MailMeta } from './EmailFrame';
import TemplateMessage, { hasTemplateErrors } from './TemplateMessage';

const ackTitle = (ack) => `Acknowledged ${formatDateTime(ack.at)} by ${ack.who}: update within the next ${ack.label}, by ${formatDateTime(ack.dueAt)}`;

/**
 * Acknowledge dialog: pick the response time (1 / 2 / 4 / 24 hours or a custom one), see the email exactly as the
 * client gets it (it follows the chosen time), and send it. `bid` can be a Bids Q row: the full bid is loaded for
 * the preview. `onSent(bid)` gets the saved bid.
 */
export function AcknowledgeModal({ bid, onClose, onSent }) {
  const { toast, currentUser } = useApp();
  const [full, setFull] = useState(bid.thread ? bid : null);
  const [loadError, setLoadError] = useState('');
  const [preset, setPreset] = useState(DEFAULT_ACK_PRESET);
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState('hours');
  const [touched, setTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  // The wording for this email (Template_DX Acknowledgement); null until it is edited.
  const [sections, setSections] = useState(null);
  const [messageErrors, setMessageErrors] = useState({});
  const now = useNow(30000);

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

  const choice = ACK_PRESETS.find((p) => p.value === preset);
  const duration = choice ? ackDuration(choice.amount, choice.unit) : ackDuration(amount, unit);
  const templateKey = full ? ackTemplateKey(full) : 'acknowledgement';
  const email = full && !duration.error ? acknowledgementEmail(full, currentUser.name, duration, sections || undefined) : null;
  const messageInvalid = Boolean(sections) && hasTemplateErrors(messageErrors);
  const previous = full ? acknowledgementsOf(full) : [];
  const last = previous[previous.length - 1];
  const showError = Boolean(duration.error) && (touched || preset !== ACK_CUSTOM || amount !== '');

  const send = async () => {
    setTouched(true);
    if (duration.error || !email || messageInvalid) return;
    setSending(true);
    setError('');
    try {
      const saved = await biddingApi.acknowledge(bid.id, { amount: duration.amount, unit: duration.unit, sections: sections || undefined }, currentUser.name);
      toast('success', `Acknowledgement sent to ${email.to.join(', ')} for ${bid.code}: update within the next ${duration.label}.`);
      onSent?.(saved);
      onClose();
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  };

  return (
    <Modal
      show
      onClose={sending ? undefined : onClose}
      size="lg"
      closeOnBackdrop={!sending}
      title={`Acknowledge ${bid.code}`}
      footer={
        <div className="d-flex w-100 justify-content-between align-items-center flex-wrap">
          <small className="text-muted">The email is sent from {BIDS_INBOX} on the bid&rsquo;s thread.</small>
          <div>
            <button type="button" className="btn btn-light mr-2" onClick={onClose} disabled={sending}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={send} disabled={sending || !email || messageInvalid}>
              {sending ? <ButtonSpinner /> : <Icon name="send" size={16} className="mr-1" />}
              Send Acknowledgement
            </button>
          </div>
        </div>
      }
    >
      <p className="text-muted small mb-3">
        Let {(full && lastInbound(full)?.from?.name) || bid.contactName || 'the client'} know the request is being reviewed, and when to expect an update.
      </p>
      <fieldset className="mb-3">
        <legend className="dx-ack-legend">Expected response time</legend>
        <div className="dx-ack-choices" role="radiogroup" aria-label="Expected response time">
          {[...ACK_PRESETS, { value: ACK_CUSTOM }].map((p) => (
            <span className="dx-ack-choice" key={p.value}>
              <input
                type="radio"
                id={`ack-time-${p.value}`}
                name="ack-time"
                value={p.value}
                checked={preset === p.value}
                onChange={() => setPreset(p.value)}
                disabled={sending}
              />
              <label htmlFor={`ack-time-${p.value}`}>{p.value === ACK_CUSTOM ? 'Custom' : durationLabel(p.amount, p.unit)}</label>
            </span>
          ))}
        </div>
        {preset === ACK_CUSTOM ? (
          <div className="input-group input-group-sm dx-ack-custom mt-2">
            <input
              id="ack-amount"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              className={`form-control ${showError ? 'is-invalid' : ''}`}
              placeholder="e.g. 3"
              aria-label="Response time"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              onBlur={() => setTouched(true)}
              disabled={sending}
              autoFocus
            />
            <div className="input-group-append">
              <select id="ack-unit" className="custom-select custom-select-sm" aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} disabled={sending}>
                {ACK_UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.many[0].toUpperCase() + u.many.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}
        {showError ? <div className="invalid-feedback d-block">{duration.error}</div> : null}
        {!duration.error ? (
          <div className="small mt-2">
            The client is told to expect an update within the next <strong>{duration.label}</strong>, by{' '}
            <strong>{formatDateTime(now + duration.minutes * 60000)}</strong>.
          </div>
        ) : null}
      </fieldset>

      {last ? (
        <div className="alert alert-light border small py-2" role="note">
          Already acknowledged {previous.length === 1 ? 'once' : `${previous.length} times`}. Last: {formatDateTime(last.at)} by {last.who}, update within the
          next {last.label} (by {formatDateTime(last.dueAt)}). This email gives the client a new time.
        </div>
      ) : null}

      <div className="d-flex align-items-center justify-content-between mb-2">
        <h6 className="dx-section-title mb-0">Email preview</h6>
        {full ? (
          <button type="button" className="btn btn-link btn-sm px-0" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            {editing ? 'Hide the message editor' : 'Edit the message'}
          </button>
        ) : null}
      </div>
      {editing && full ? (
        <div className="mb-3">
          <TemplateMessage
            key={templateKey}
            templateKey={templateKey}
            initial={sections || templateSections(templateKey)}
            idPrefix="ack-msg"
            rows={5}
            disabled={sending}
            onChange={(next, errs) => {
              setSections(next);
              setMessageErrors(errs);
            }}
          />
        </div>
      ) : null}
      {loadError ? (
        <div className="alert alert-danger small" role="alert">
          The bid could not be loaded: {loadError}
        </div>
      ) : !full ? (
        <Spinner className="py-4" label="Loading the bid" />
      ) : email ? (
        <div className="dx-bid-preview">
          <MailMeta email={email} />
          <EmailFrame html={email.html} title="Acknowledgement email preview" />
        </div>
      ) : (
        <p className="text-muted small mb-0">Enter a valid response time to see the email.</p>
      )}
      {error ? (
        <div className="alert alert-danger small mt-3 mb-0" role="alert">
          The acknowledgement was not sent: {error}
        </div>
      ) : null}
    </Modal>
  );
}

/** "Acknowledge" for a bid the user may acknowledge (In Progress, quote not sent yet); opens the dialog. */
export function AcknowledgeButton({ bid, onSent, className = 'btn btn-outline-primary btn-sm', label = 'Acknowledge', icon = true }) {
  const { currentUser } = useApp();
  const [open, setOpen] = useState(false);
  if (!canEditBids(currentUser) || !canAcknowledge(bid)) return null;
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setOpen(true)}
        disabled={!bid.assignedTo}
        title={bid.assignedTo ? 'Tell the client the bid is being reviewed and when to expect an update' : ASSIGN_FIRST}
        aria-label={`${label} ${bid.code}`}
      >
        {icon ? <Icon name="mail" size={15} className="mr-1" /> : null}
        {label}
      </button>
      {open ? <AcknowledgeModal bid={bid} onClose={() => setOpen(false)} onSent={onSent} /> : null}
    </>
  );
}

/** "Acknowledged" with the time left on the latest commitment while the quote is not sent; nothing before. */
export function AckStatus({ bid, now, className = '' }) {
  const progress = ackProgress(bid, now);
  if (!progress) return null;
  return (
    <span className={`dx-ack-status ${className}`} title={ackTitle(progress.ack)}>
      <span className="dx-ack-badge">
        <Icon name="check" size={12} />
        Acknowledged
      </span>
      {progress.open ? <span className={`dx-bid-tat dx-bid-tat-${progress.tone}`}>{progress.label}</span> : null}
    </span>
  );
}

// One sent acknowledgement in a dialog, as the client received it.
function AckEmailModal({ ack, onClose }) {
  return (
    <Modal
      show
      onClose={onClose}
      size="lg"
      title={`Acknowledgement sent ${formatDateTime(ack.at)}`}
      footer={
        <div className="d-flex w-100 justify-content-end">
          <button type="button" className="btn btn-light" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <p className="small mb-2">
        Sent by {ack.who}. Committed response time: within {ack.label}, by {formatDateTime(ack.dueAt)}.
      </p>
      <div className="dx-bid-preview">
        <MailMeta email={ack} />
        <EmailFrame html={ack.html} title="Acknowledgement email" />
      </div>
    </Modal>
  );
}

/**
 * Acknowledgement card on the Bid Email tab: whether the client was acknowledged, every acknowledgement sent
 * (newest first, with its time, committed response time, recipients and email) and the action to send one.
 */
export function AckHistoryCard({ bid, onSent, now }) {
  const [viewing, setViewing] = useState(null);
  const acks = acknowledgementsOf(bid);
  const eligible = canAcknowledge(bid);
  if (!acks.length && !eligible) return null;
  const progress = ackProgress(bid, now);
  const newestFirst = acks.map((a, i) => ({ ...a, next: acks[i + 1] || null })).reverse();

  return (
    <div className="card dx-inner-card mb-4">
      <div className="card-body">
        <div className="d-flex justify-content-between align-items-center flex-wrap mb-2">
          <h6 className="dx-section-title mb-0">Acknowledgement</h6>
          {acks.length ? <AckStatus bid={bid} now={now} /> : <span className="badge badge-light border">Not acknowledged</span>}
        </div>
        {acks.length === 0 ? (
          <p className="small text-muted mb-0">Let the client know the bid is being reviewed and when to expect an update.</p>
        ) : (
          <ol className="list-unstyled dx-ack-history mb-0" aria-label="Acknowledgement history">
            {newestFirst.map((a) => {
              let outcome = '';
              if (a.next) outcome = `New time given ${formatDateTime(a.next.at)}`;
              else if (progress && !progress.open && progress.tone === 'done') outcome = progress.label;
              return (
                <li key={a.id}>
                  <strong>Update within {a.label}</strong>
                  <div className="small">Committed: by {formatDateTime(a.dueAt)}</div>
                  <div className="small text-muted">
                    Sent <time dateTime={a.at}>{formatDateTime(a.at)}</time> by {a.who}
                  </div>
                  <div className="small text-muted text-break">To {a.to.join(', ')}</div>
                  {outcome ? <div className="small text-muted">{outcome}</div> : null}
                  <button type="button" className="btn btn-link btn-sm p-0 dx-ack-view" onClick={() => setViewing(a)}>
                    View email
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {eligible ? (
          <AcknowledgeButton
            bid={bid}
            onSent={onSent}
            className="btn btn-outline-primary btn-sm btn-block mt-3"
            label={acks.length ? 'Send a New Response Time' : 'Acknowledge'}
          />
        ) : null}
      </div>
      {viewing ? <AckEmailModal ack={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}
