import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icons';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../api/biddingApi';
import { BID_STATUS, BIDS_INBOX, BIDS_INBOX_NAME, DEFAULT_SALES_CC } from '../constants';
import { emailListError, isSalesCc, outgoingCc, parseEmailList } from '../format';
import { buildEmailContent, buildQuoteSubject, htmlToText, placeQuote, quoteHtml, subjectCore } from '../quoteEmail';
import { COMPOSE_MODES, buildReply, canReplyAll, isReplyDirty } from '../reply';
import RichTextEditor from './RichTextEditor';

const validate = (reply) => {
  const errors = {};
  const to = emailListError(reply.to, { required: true });
  if (to) errors.to = to;
  const cc = emailListError(reply.cc);
  if (cc) errors.cc = cc;
  if (!subjectCore(reply.subject)) errors.subject = 'Subject is required.';
  if (!htmlToText(reply.body)) errors.body = 'Write a message before sending.';
  return errors;
};

// The email exactly as the client receives it, rendered in a sandboxed frame (no scripts).
function EmailPreview({ reply, subject }) {
  const frame = useRef(null);
  const [height, setHeight] = useState(420);
  const { html } = buildEmailContent(reply.body, subject);
  const fit = () => {
    const doc = frame.current?.contentDocument;
    if (doc) setHeight(doc.documentElement.scrollHeight + 2);
  };
  return (
    <div className="dx-bid-preview">
      <dl className="dx-bid-mail-meta dx-bid-preview-meta">
        <div>
          <dt>From:</dt> <dd>{BIDS_INBOX_NAME} &lt;{BIDS_INBOX}&gt;</dd>
        </div>
        <div>
          <dt>To:</dt> <dd>{parseEmailList(reply.to).join(', ') || '—'}</dd>
        </div>
        <div>
          <dt>Cc:</dt> <dd>{outgoingCc(reply.to, reply.cc).join(', ')}</dd>
        </div>
        <div>
          <dt>Subject:</dt> <dd className="font-weight-bold">{subject || '—'}</dd>
        </div>
      </dl>
      <iframe ref={frame} title="Email preview" className="dx-bid-preview-frame" sandbox="allow-same-origin" srcDoc={html} style={{ height }} onLoad={fit} />
    </div>
  );
}

const LockIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M18 8h-1V6A5 5 0 0 0 7 6v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zm-6 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3.1-9H8.9V6a3.1 3.1 0 0 1 6.2 0v2z" />
  </svg>
);

/**
 * CC field: DEFAULT_SALES_CC as a locked chip (left out when it is already in To), then free input for more
 * addresses. `value` holds only the extra addresses.
 */
function CcField({ to, value, onChange, invalid }) {
  const salesInTo = parseEmailList(to).some(isSalesCc);
  return (
    <div
      className={`dx-cc-box form-control form-control-sm ${invalid ? 'is-invalid' : ''}`}
      onClick={(e) => e.currentTarget.querySelector('input')?.focus()}
      role="presentation"
    >
      {salesInTo ? null : (
        <span className="dx-cc-chip" title={`${DEFAULT_SALES_CC} is copied on every Bidding email and cannot be removed.`}>
          <LockIcon />
          {DEFAULT_SALES_CC}
          <span className="sr-only"> (always copied, cannot be removed)</span>
        </span>
      )}
      <input
        id="rc-cc"
        className="dx-cc-input"
        placeholder="Add more, separate with commas"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || undefined}
      />
    </div>
  );
}

/**
 * Inline Reply / Reply All / Forward composer under the email thread.
 * The draft lives in the workspace (`reply` / `setReply`) so it survives switching to Specs and back.
 */
export default function ReplyComposer({ bid, reply, setReply, specs, specsDirty, onSent }) {
  const { toast, confirm, currentUser } = useApp();
  const [sending, setSending] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState('');
  const [preview, setPreview] = useState(false);
  const editorRef = useRef(null);
  const sectionRef = useRef(null);
  const sender = currentUser.name;
  const replyAll = canReplyAll(bid);
  const draftId = reply?.draftId;
  const forwarding = reply?.mode === 'forward';

  // A new forward (also one started from a message in the thread) opens in the editor with the cursor on
  // its empty note line.
  useEffect(() => {
    if (!draftId) return undefined;
    setPreview(false);
    if (!forwarding) return undefined;
    sectionRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    const t = setTimeout(() => editorRef.current?.focusStart(), 60);
    return () => clearTimeout(t);
  }, [draftId, forwarding]);

  const open = (mode) => {
    setShowErrors(false);
    setServerError('');
    setPreview(false);
    setReply(buildReply(mode, bid, sender, specs));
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
  const sendSubject = buildQuoteSubject(reply.subject, bid, { forward: reply.mode === 'forward' });
  const err = (k) => (showErrors ? errors[k] : '');
  const update = (patch) => {
    setReply({ ...reply, ...patch });
    setServerError('');
  };

  // Switching mode keeps a body the user has already written; otherwise it takes the new template.
  const switchMode = (mode) => {
    if (mode === reply.mode) return;
    const fresh = buildReply(mode, bid, sender, specs);
    if (isReplyDirty(reply)) setReply({ ...fresh, draftId: reply.draftId, body: reply.body, initialBody: reply.initialBody });
    else setReply(fresh);
  };

  // Inserts the HTML quote at the cursor; a second click replaces the quote already in the message.
  const addQuote = () => {
    const quote = quoteHtml(specs);
    if (!quote) {
      toast('warning', 'Select a market and enter its N, plus LOI and IR (or a manual CPI), for at least one target group on the Specs tab first.');
      return;
    }
    if (editorRef.current) editorRef.current.insertQuote(quote);
    else update({ body: placeQuote(reply.body, quote) });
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
      // The API rebuilds the subject the same way, so a deleted "|| (DXQ-…)" suffix is always added back.
      const message = { mode: reply.mode, to: reply.to, cc: reply.cc, subject: sendSubject, html: reply.body };
      const saved = await biddingApi.sendEmail(bid.id, message, { markSubmitted }, currentUser.name);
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

  return (
    <section ref={sectionRef} className="dx-bid-composer" aria-label="Compose email">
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
            <CcField to={reply.to} value={reply.cc} onChange={(cc) => update({ cc })} invalid={Boolean(err('cc'))} />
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
        {sendSubject && sendSubject !== reply.subject.trim() ? (
          <small className="text-muted d-block mt-1">Will be sent as: {sendSubject}</small>
        ) : null}
      </Field>
      <Field label="Message" required htmlFor="rc-body" error={err('body')} className="mb-2">
        <div className="d-flex align-items-center justify-content-between flex-wrap mb-2 dx-bid-composer-tools">
          <div className="d-flex align-items-center flex-wrap">
            <button type="button" className="btn btn-outline-secondary btn-sm mr-2" onClick={addQuote}>
              Insert Quote from Specs
            </button>
            <small className="text-muted">
              Adds the pricing tables at the cursor; inserting again replaces them{specsDirty ? ' (includes unsaved Specs changes)' : ''}.
            </small>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${preview ? 'btn-dark' : 'btn-outline-dark'}`}
            aria-pressed={preview}
            onClick={() => setPreview((v) => !v)}
          >
            {preview ? 'Back to Edit' : 'Preview'}
          </button>
        </div>
        {preview ? (
          <EmailPreview reply={reply} subject={sendSubject} />
        ) : (
          <RichTextEditor id="rc-body" ref={editorRef} value={reply.body} onChange={(body) => update({ body })} invalid={Boolean(err('body'))} />
        )}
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
