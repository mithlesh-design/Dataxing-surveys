import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icons';
import { Field } from '../../components/ui/FormBits';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../api/biddingApi';
import { ASSIGN_FIRST, BID_STATUS, BIDS_INBOX, BIDS_INBOX_NAME, isClosedBid } from '../constants';
import { emailListError, outgoingCc, parseEmailList } from '../format';
import { buildEmailContent, buildQuoteSubject, htmlToText, noQuoteMessage, placeQuote, subjectCore } from '../quoteEmail';
import { COMPOSE_MODES, bidQuoteHtml, buildReply, canReplyAll, isReplyDirty } from '../reply';
import { submissionIssues } from '../submission';
import EmailFrame from './EmailFrame';
import RichTextEditor from './RichTextEditor';
import SalesCcField from './SalesCcField';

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

// The email exactly as the client receives it.
function EmailPreview({ reply, subject }) {
  const { html } = buildEmailContent(reply.body, subject);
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
      <EmailFrame html={html} title="Email preview" />
    </div>
  );
}

// Mandatory fields (point 9): what still stops "Send & Mark Bid Submitted".
function SubmissionChecklist({ issues }) {
  if (!issues.length) {
    return (
      <div className="dx-submit-check dx-submit-check-ok small" role="status">
        <Icon name="check" size={14} className="mr-1" />
        Ready to submit: study type, complete specs and the quote are in place.
      </div>
    );
  }
  return (
    <div className="dx-submit-check small" role="status">
      <strong>Before the bid can be submitted:</strong>
      <ul className="mb-0 pl-3">
        {issues.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Inline Reply / Reply All / Forward composer under the email thread. A reply keeps the email trail below the
 * signature (point 1): it answers the existing thread, so changes to the bid stay on this bid.
 * The draft lives in the workspace (`reply` / `setReply`) so it survives switching to Specs and back.
 */
export default function ReplyComposer({ bid, reply, setReply, specs, savedSpecs, specsDirty, onSent }) {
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

  if (!bid.assignedTo) {
    return (
      <div className="dx-bid-reply-actions">
        <small className="text-muted">{ASSIGN_FIRST} Replies and quotes open once it is assigned.</small>
      </div>
    );
  }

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
    const quote = bidQuoteHtml(specs, bid);
    if (!quote) {
      toast('warning', noQuoteMessage(specs, ' on the Specs tab'));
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
  // A bid marked Bid Lost / Rejected / Passed is not quoted or submitted any more; it can still be answered.
  const closed = isClosedBid(bid);
  const issues = closed || ordered ? [] : submissionIssues({ bid, savedSpecs, specsDirty, bodyHtml: reply.body });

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
            <SalesCcField id="rc-cc" small to={reply.to} value={reply.cc} onChange={(cc) => update({ cc })} invalid={Boolean(err('cc'))} />
          </Field>
        </div>
      </div>
      <Field label="Subject" required htmlFor="rc-subject" error={err('subject')}>
        <input
          id="rc-subject"
          className={`form-control form-control-sm ${err('subject') ? 'is-invalid' : ''}`}
          value={reply.subject}
          onChange={(e) => update({ subject: e.target.value })}
        />
        {sendSubject && sendSubject !== reply.subject.trim() ? (
          <small className="text-muted d-block mt-1">Will be sent as: {sendSubject}</small>
        ) : null}
      </Field>
      <Field label="Message" required htmlFor="rc-body" error={err('body')} className="mb-2">
        <div className="d-flex align-items-center justify-content-between flex-wrap mb-2 dx-bid-composer-tools">
          {closed ? (
            <small className="text-muted">The bid is {BID_STATUS.CLOSED}: it is not quoted.</small>
          ) : (
            <div className="d-flex align-items-center flex-wrap">
              <button type="button" className="btn btn-outline-secondary btn-sm mr-2" onClick={addQuote}>
                Insert Quote from Specs
              </button>
              <small className="text-muted">
                Adds the pricing tables at the cursor; inserting again replaces them{specsDirty ? ' (includes unsaved Specs changes)' : ''}.
              </small>
            </div>
          )}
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

      {closed || ordered || forwarding ? null : <SubmissionChecklist issues={issues} />}
      <div className="d-flex justify-content-between align-items-center flex-wrap dx-bid-composer-actions">
        <button type="button" className="btn btn-light" onClick={discard} disabled={!!sending}>
          Discard
        </button>
        <div className="d-flex align-items-center flex-wrap">
          <button type="button" className="btn btn-outline-primary mr-2" onClick={() => send(false)} disabled={!!sending}>
            {sending === 'send' ? <ButtonSpinner /> : <Icon name="send" size={15} className="mr-1" />}
            Send
          </button>
          {closed ? null : (
            <button
              type="button"
              className="btn btn-primary rounded-pill px-3"
              onClick={() => send(true)}
              disabled={!!sending || ordered || issues.length > 0}
              title={ordered ? 'This bid is already Ordered.' : issues.length ? 'Complete the checklist above first.' : undefined}
            >
              {sending === 'submit' ? <ButtonSpinner /> : null}
              Send &amp; Mark Bid Submitted
            </button>
          )}
        </div>
      </div>
      {showErrors && Object.keys(errors).length ? <small className="text-danger d-block mt-2">Fix the highlighted fields to send.</small> : null}
    </section>
  );
}
