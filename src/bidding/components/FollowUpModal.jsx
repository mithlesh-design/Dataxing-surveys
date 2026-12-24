import { useEffect, useState } from 'react';
import Icon from '../../components/Icons';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { BIDS_INBOX } from '../constants';
import { followUpEmail } from '../reply';
import { FOLLOW_UP_TEMPLATES, followUpTemplateFor, standardTemplate, templateSections } from '../templates';
import EmailFrame, { MailMeta } from './EmailFrame';
import TemplateMessage, { hasTemplateErrors } from './TemplateMessage';

/**
 * Follow-up on a quote awaiting the client's feedback (Template_DX Follow up 1 / 2): Follow-up 1 the first time,
 * Follow-up 2 after that (either can be chosen), with the message editable for this email. Sent on the bid's thread
 * with the email trail. `row` is a Follow-up Tracker row (or a bid); `onSent(bid)` gets the saved bid.
 */
export default function FollowUpModal({ row, onClose, onSent }) {
  const { toast, currentUser } = useApp();
  const [bid, setBid] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [key, setKey] = useState(followUpTemplateFor(row.followUps || 0));
  const [sections, setSections] = useState(null);
  const [errors, setErrors] = useState({});
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    biddingApi
      .get(row.id)
      .then((b) => live && setBid(b))
      .catch((err) => live && setLoadError(err.message));
    return () => {
      live = false;
    };
  }, [row.id]);

  const email = bid ? followUpEmail(bid, currentUser.name, { key, sections: sections || undefined }) : null;
  const invalid = Boolean(sections) && hasTemplateErrors(errors);

  const send = async () => {
    setSending(true);
    setError('');
    try {
      const saved = await biddingApi.sendFollowUp(row.id, { key, sections: sections || undefined }, currentUser.name);
      toast('success', `Follow-up sent to ${email.to.join(', ')} for ${row.code}.`);
      onSent(saved);
    } catch (err) {
      setError(err.message);
      setSending(false);
    }
  };

  return (
    <Modal
      show
      size="lg"
      onClose={sending ? undefined : onClose}
      closeOnBackdrop={!sending}
      title={`Follow up: ${row.code}`}
      footer={
        <div className="d-flex w-100 justify-content-between align-items-center flex-wrap">
          <small className="text-muted">Sent from {BIDS_INBOX} on the bid&rsquo;s thread, with the email trail.</small>
          <div>
            <button type="button" className="btn btn-light mr-2" onClick={onClose} disabled={sending}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={send} disabled={sending || !email || invalid}>
              {sending ? <ButtonSpinner /> : <Icon name="send" size={16} className="mr-1" />}
              Send Follow-up
            </button>
          </div>
        </div>
      }
    >
      <p className="small text-muted mb-2">
        Quote sent {formatDateTime(row.quotedAt)}
        {row.followUps ? ` · ${row.followUps} follow-up${row.followUps === 1 ? '' : 's'} so far, the last ${formatDateTime(row.lastFollowUpAt)}` : ' · no follow-up yet'}.
      </p>
      <div className="dx-radio-group mb-2" role="radiogroup" aria-label="Template">
        {FOLLOW_UP_TEMPLATES.map((k) => (
          <div className="dx-radio d-inline-flex mr-3" key={k}>
            <input
              id={`fu-${k}`}
              type="radio"
              name="fu-template"
              checked={key === k}
              onChange={() => {
                setKey(k);
                setSections(null);
                setErrors({});
              }}
              disabled={sending}
            />
            <label htmlFor={`fu-${k}`}>{standardTemplate(k).name}</label>
          </div>
        ))}
        <button type="button" className="btn btn-link btn-sm px-0" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
          {editing ? 'Hide the message editor' : 'Edit the message'}
        </button>
      </div>
      {editing ? (
        <div className="mb-3">
          <TemplateMessage
            key={key}
            templateKey={key}
            initial={sections || templateSections(key)}
            idPrefix="fu-msg"
            rows={5}
            disabled={sending}
            onChange={(next, errs) => {
              setSections(next);
              setErrors(errs);
            }}
          />
        </div>
      ) : null}
      {loadError ? (
        <div className="alert alert-danger small">The bid could not be loaded: {loadError}</div>
      ) : !email ? (
        <Spinner className="py-4" label="Loading the bid" />
      ) : (
        <div className="dx-bid-preview">
          <MailMeta email={email} />
          <EmailFrame html={email.html} title="Follow-up preview" />
        </div>
      )}
      {error ? <div className="alert alert-danger small mt-3 mb-0">The follow-up was not sent: {error}</div> : null}
    </Modal>
  );
}
