import Icon from '../../components/Icons';
import { formatDateTime } from '../../utils/format';
import { BIDS_INBOX } from '../constants';
import { formatBytes, initials } from '../format';

function Message({ message }) {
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
              <strong>{message.from.name || message.from.email}</strong>
              {message.from.name && message.from.name !== message.from.email && (
                <span className="text-muted"> &lt;{message.from.email}&gt;</span>
              )}
            </span>
            <time className="text-muted small" dateTime={message.at}>
              {formatDateTime(message.at)}
            </time>
          </div>
          <dl className="dx-bid-mail-meta">
            <div>
              <dt>To:</dt> <dd>{message.to.join(', ')}</dd>
            </div>
            {message.cc.length ? (
              <div>
                <dt>CC:</dt> <dd>{message.cc.join(', ')}</dd>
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
      <div className="dx-bid-mail-body">{message.body}</div>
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

// The bid's email conversation as synced from the sales inbox, oldest first.
export default function EmailThread({ bid, footer }) {
  return (
    <div className="card dx-inner-card mb-4">
      <div className="card-body">
        <div className="d-flex justify-content-between align-items-center flex-wrap mb-1">
          <h6 className="dx-section-title mb-0">
            <Icon name="mail" size={18} className="mr-1 dx-bid-title-icon" />
            {bid.subject}
          </h6>
          <small className="text-muted">
            {bid.thread.length} message{bid.thread.length === 1 ? '' : 's'} &middot; {BIDS_INBOX}
          </small>
        </div>
        {bid.thread.map((m) => (
          <Message key={m.id} message={m} />
        ))}
        {footer}
      </div>
    </div>
  );
}
