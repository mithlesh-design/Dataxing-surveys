import { useMemo } from 'react';
import Icon from '../../components/Icons';
import { formatDateTime } from '../../utils/format';
import { BIDS_INBOX } from '../constants';
import { formatBytes, initials } from '../format';
import { quoteRef, sanitizeEmailHtml } from '../quoteEmail';

// HTML emails are shown sanitised; older emails that only have plain text keep their line breaks.
function MessageBody({ message }) {
  const html = useMemo(() => (message.html ? sanitizeEmailHtml(message.html) : ''), [message.html]);
  if (!html) return <div className="dx-bid-mail-body">{message.body}</div>;
  return <div className="dx-bid-mail-body dx-bid-mail-html" dangerouslySetInnerHTML={{ __html: html }} />;
}

function Message({ message, isNew, onForward }) {
  const out = message.direction === 'out';
  return (
    <article className={`dx-bid-mail ${out ? 'dx-bid-mail-out' : ''}`}>
      <header className="dx-bid-mail-head">
        <div className="dx-bid-avatar" aria-hidden="true">
          {out ? 'DX' : initials(message.from.name)}
        </div>
        <div className="dx-bid-mail-who">
          <div className="d-flex justify-content-between flex-wrap">
            <span>
              {isNew ? <span className="badge badge-danger mr-1">New</span> : null}
              <strong>{message.from.name || message.from.email}</strong>
              {message.from.name && message.from.name !== message.from.email && (
                <span className="text-muted"> &lt;{message.from.email}&gt;</span>
              )}
              {message.closing ? <span className="dx-ack-badge dx-close-mail-badge ml-2">Closing email</span> : null}
              {message.ack ? (
                <span className="dx-ack-badge dx-ack-mail-badge ml-2" title={`Committed: update by ${formatDateTime(message.ack.dueAt)}`}>
                  Acknowledgement &middot; update within {message.ack.label}
                </span>
              ) : null}
            </span>
            <span className="d-inline-flex align-items-center dx-bid-mail-when">
              <time className="text-muted small" dateTime={message.at}>
                {formatDateTime(message.at)}
              </time>
              {onForward ? (
                <button
                  type="button"
                  className="btn btn-link btn-sm dx-bid-mail-forward"
                  onClick={() => onForward(message)}
                  title="Forward this email"
                  aria-label={`Forward the email from ${message.from.name || message.from.email}, ${formatDateTime(message.at)}`}
                >
                  <Icon name="forward" size={15} className="mr-1" />
                  Forward
                </button>
              ) : null}
            </span>
          </div>
          <dl className="dx-bid-mail-meta">
            <div>
              <dt>To:</dt> <dd>{message.to.join(', ')}</dd>
            </div>
            {message.cc.length ? (
              <div>
                <dt>Cc:</dt> <dd>{message.cc.join(', ')}</dd>
              </div>
            ) : null}
            {out && message.sentBy ? (
              <div>
                <dt>Sent by:</dt> <dd>{message.sentBy}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      </header>
      <div className="dx-bid-mail-subject">{message.subject}</div>
      <MessageBody message={message} />
      {message.attachments.length ? (
        <ul className="dx-bid-attachments list-unstyled mb-0" aria-label="Attachments">
          {message.attachments.map((a) => (
            <li key={a.name} className="dx-bid-chip" title={a.name}>
              <Icon name="attachFile" size={14} />
              <span className="dx-bid-chip-name">{a.name}</span>
              <span className="text-muted">{formatBytes(a.size)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

// The bid's email conversation as synced from the sales inbox, oldest first. `onForward(message)` adds a
// Forward action to every email; `newIds` are the client replies to mark as new.
export default function EmailThread({ bid, footer, onForward, newIds = [] }) {
  return (
    <div className="card dx-inner-card mb-4">
      <div className="card-body">
        <div className="d-flex justify-content-between align-items-center flex-wrap mb-1">
          <h6 className="dx-section-title mb-0">
            <Icon name="mail" size={18} className="mr-1 dx-bid-title-icon" />
            {bid.subject}
          </h6>
          <small className="text-muted">
            {bid.thread.length} message{bid.thread.length === 1 ? '' : 's'} linked to {quoteRef(bid)} &middot; {BIDS_INBOX}
          </small>
        </div>
        {bid.thread.map((m) => (
          <Message key={m.id} message={m} isNew={newIds.includes(m.id)} onForward={onForward} />
        ))}
        {footer}
      </div>
    </div>
  );
}
