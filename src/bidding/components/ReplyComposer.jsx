import { useRef, useState } from 'react';
import Icon from '../../components/Icons';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../api/biddingApi';
import { BID_STATUS, BIDS_INBOX, BIDS_INBOX_NAME } from '../constants';
import { emailListError, parseEmailList } from '../format';
import { COMPOSE_MODES, buildReply, canReplyAll, insertQuote, isReplyDirty } from '../reply';
import { quoteText } from '../specs';

const validate = (reply) => {
  const errors = {};
  const to = emailListError(reply.to, { required: true });
  if (to) errors.to = to;
  const cc = emailListError(reply.cc);
  if (cc) errors.cc = cc;
  if (!reply.subject.trim()) errors.subject = 'Subject is required.';
  if (!reply.body.trim()) errors.body = 'Write a message before sending.';
  return errors;
};

/**
 * Inline Reply / Reply All / Forward composer under the email thread.
 * The draft lives in the workspace (`reply` / `setReply`) so it survives switching to Specs and back.
 */
export default function ReplyComposer({ bid, reply, setReply, specs, specsDirty, onSent }) {
  const { toast, confirm, currentUser } = useApp();
  const [sending, setSending] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState('');
  const bodyRef = useRef(null);
  const caret = useRef(null);
  const sender = bid.assignedTo || currentUser.name;
  const replyAll = canReplyAll(bid);

  const open = (mode) => {
    caret.current = null;
    setShowErrors(false);
    setServerError('');
    setReply(buildReply(mode, bid, sender));
  };

  if (!reply) {
    return (
      <div className="dx-bid-reply-actions">
        {COMPOSE_MODES.filter((m) => m.value !== 'replyAll' || replyAll).map((m) => (
          <button key={m.value} type="button" className="btn btn-outline-secondary btn-sm mr-2" onClick={() => open(m.value)}>
            <Icon name={m.icon} size={16} className="mr-1" />
            {m.label}
          </button>
        ))}
      </div>
    );
  }

  const errors = validate(reply);
  const err = (k) => (showErrors ? errors[k] : '');
  const update = (patch) => {
    setReply({ ...reply, ...patch });
    setServerError('');
  };

  // Switching mode keeps a body the user has already written; otherwise it takes the new template.
  const switchMode = (mode) => {
    if (mode === reply.mode) return;
    const fresh = buildReply(mode, bid, sender);
    if (isReplyDirty(reply)) setReply({ ...fresh, body: reply.body, initialBody: reply.initialBody });
    else {
      caret.current = null;
      setReply(fresh);
    }
  };

  const addQuote = () => {
    const quote = quoteText(specs);
    if (!quote) {
      toast('warning', 'Add N plus LOI and IR (or a manual CPI) for at least one target group on the Specs tab first.');
      return;
    }
    const next = insertQuote(reply.body, quote, caret.current);
    update({ body: next.body });
    caret.current = next.caret;
    requestAnimationFrame(() => {
      const el = bodyRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.caret, next.caret);
    });
  };

  const discard = async () => {
    if (isReplyDirty(reply)) {
      const ok = await confirm({
        title: 'Discard this draft?',
        message: 'The message you have written will be lost.',
        confirmText: 'Discard',
        variant: 'danger',
      });
      if (!ok) return;
    }
    setReply(null);
  };

  const send = async (markSubmitted) => {
    if (Object.keys(errors).length) {
      setShowErrors(true);
      return;
    }
    setSending(markSubmitted ? 'submit' : 'send');
    setServerError('');
    try {
      const saved = await biddingApi.sendEmail(bid.id, reply, { markSubmitted }, currentUser.name);
      const to = parseEmailList(reply.to).join(', ');
      toast(
        'success',
        markSubmitted
          ? `Quote sent to ${to}. ${bid.code} is now ${BID_STATUS.SUBMITTED}.`
          : `${reply.mode === 'forward' ? 'Forwarded' : 'Reply sent'} to ${to}.`,
      );
      setShowErrors(false);
      setReply(null);
      onSent(saved);
    } catch (e) {
      setServerError(e.message);
    } finally {
      setSending('');
    }
  };

  const ordered = bid.status === BID_STATUS.ORDERED;
  const trackCaret = (e) => {
    caret.current = e.target.selectionStart;
  };

  return (
    <section className="dx-bid-composer" aria-label="Compose email">
      <div className="d-flex justify-content-between align-items-center flex-wrap mb-3 dx-bid-composer-top">
        <div className="btn-group btn-group-sm" role="group" aria-label="Compose mode">
          {COMPOSE_MODES.filter((m) => m.value !== 'replyAll' || replyAll).map((m) => (
            <button
              key={m.value}
              type="button"
              className={`btn ${reply.mode === m.value ? 'btn-dark' : 'btn-outline-dark'}`}
              aria-pressed={reply.mode === m.value}
              onClick={() => switchMode(m.value)}
            >
              <Icon name={m.icon} size={15} className="mr-1" />
              {m.label}
            </button>
          ))}
        </div>
        <small className="text-muted">
          From: {BIDS_INBOX_NAME} &lt;{BIDS_INBOX}&gt;
        </small>
      </div>

      {serverError ? (
        <div className="alert alert-danger py-2" role="alert">
          {serverError}
        </div>
      ) : null}

      <div className="form-row">
        <div className="col-md-6">
          <Field label="To" required htmlFor="rc-to" error={err('to')}>
            <input
              id="rc-to"
              className={`form-control form-control-sm ${err('to') ? 'is-invalid' : ''}`}
              placeholder="name@company.com, separate several with commas"
              value={reply.to}
              onChange={(e) => update({ to: e.target.value })}
            />
          </Field>
        </div>
        <div className="col-md-6">
          <Field label="CC" htmlFor="rc-cc" error={err('cc')}>
            <input
              id="rc-cc"
              className={`form-control form-control-sm ${err('cc') ? 'is-invalid' : ''}`}
              value={reply.cc}
              onChange={(e) => update({ cc: e.target.value })}
            />
          </Field>
        </div>
      </div>
      <Field label="Subject" required htmlFor="rc-subject" error={err('subject')}>
        <input
          id="rc-subject"
          className={`form-control form-control-sm ${err('subject') ? 'is-invalid' : ''}`}
          maxLength={200}
          value={reply.subject}
          onChange={(e) => update({ subject: e.target.value })}
        />
      </Field>
      <Field label="Message" required htmlFor="rc-body" error={err('body')} className="mb-2">
        <div className="d-flex align-items-center flex-wrap mb-2">
          <button type="button" className="btn btn-outline-secondary btn-sm mr-2" onClick={addQuote}>
            Insert Quote from Specs
          </button>
          <small className="text-muted">
            Adds the pricing table at the cursor{specsDirty ? ' (includes unsaved Specs changes)' : ''}.
          </small>
        </div>
        <textarea
          id="rc-body"
          ref={bodyRef}
          rows={12}
          className={`form-control dx-bid-composer-body ${err('body') ? 'is-invalid' : ''}`}
          value={reply.body}
          onChange={(e) => {
            update({ body: e.target.value });
            trackCaret(e);
          }}
          onSelect={trackCaret}
        />
      </Field>

      <div className="d-flex justify-content-between align-items-center flex-wrap dx-bid-composer-actions">
        <button type="button" className="btn btn-light" onClick={discard} disabled={!!sending}>
          Discard
        </button>
        <div className="d-flex align-items-center flex-wrap">
          <button type="button" className="btn btn-outline-primary mr-2" onClick={() => send(false)} disabled={!!sending}>
            {sending === 'send' ? <ButtonSpinner /> : <Icon name="send" size={15} className="mr-1" />}
            Send
          </button>
          <button
            type="button"
            className="btn btn-primary rounded-pill px-3"
            onClick={() => send(true)}
            disabled={!!sending || ordered}
            title={ordered ? 'This bid is already Ordered.' : undefined}
          >
            {sending === 'submit' ? <ButtonSpinner /> : null}
            Send &amp; Mark Bid Submitted
          </button>
        </div>
      </div>
      {showErrors && Object.keys(errors).length ? <small className="text-danger d-block mt-2">Fix the highlighted fields to send.</small> : null}
    </section>
  );
}
