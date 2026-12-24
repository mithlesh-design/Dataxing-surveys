import { useRef, useState } from 'react';
import { BIDS_INBOX, BIDS_INBOX_NAME } from '../constants';

// An HTML email exactly as its recipient sees it, in a sandboxed frame (no scripts) as tall as the email.
export default function EmailFrame({ html, title }) {
  const frame = useRef(null);
  const [height, setHeight] = useState(420);
  // Measured with the frame collapsed: inside a frame the document is never shorter than the frame itself.
  const fit = () => {
    const el = frame.current;
    const doc = el?.contentDocument;
    if (!doc) return;
    el.style.height = '0px';
    const next = doc.documentElement.scrollHeight + 2;
    el.style.height = `${next}px`;
    setHeight(next);
  };
  return <iframe ref={frame} title={title} className="dx-bid-preview-frame" sandbox="allow-same-origin" srcDoc={html} style={{ height }} onLoad={fit} />;
}

// From / To / Cc / Subject of an email the system sends to the client, above its email.
export function MailMeta({ email }) {
  return (
    <dl className="dx-bid-mail-meta dx-bid-preview-meta">
      <div>
        <dt>From:</dt> <dd>{BIDS_INBOX_NAME} &lt;{BIDS_INBOX}&gt;</dd>
      </div>
      <div>
        <dt>To:</dt> <dd>{email.to.join(', ')}</dd>
      </div>
      <div>
        <dt>Cc:</dt> <dd>{email.cc.join(', ')}</dd>
      </div>
      <div>
        <dt>Subject:</dt> <dd className="font-weight-bold">{email.subject}</dd>
      </div>
    </dl>
  );
}
