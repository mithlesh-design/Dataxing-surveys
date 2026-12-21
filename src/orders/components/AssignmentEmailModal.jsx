import Modal from '../../components/ui/Modal';
import EmailFrame from '../../bidding/components/EmailFrame';
import { BIDS_INBOX, BIDS_INBOX_NAME } from '../../bidding/constants';
import { formatDateTime } from '../../utils/format';

// The email a PM got when an order was assigned to them (an entry of order.emails). `email` null = closed.
export default function AssignmentEmailModal({ email, onClose }) {
  return (
    <Modal show={Boolean(email)} onClose={onClose} size="lg" title="Assignment email">
      {email ? (
        <>
          <dl className="dx-bid-mail-meta dx-bid-preview-meta">
            <div>
              <dt>From:</dt>{' '}
              <dd>
                {BIDS_INBOX_NAME} &lt;{BIDS_INBOX}&gt;
              </dd>
            </div>
            <div>
              <dt>To:</dt>{' '}
              <dd>
                {email.pmName} &lt;{email.to}&gt;
              </dd>
            </div>
            <div>
              <dt>Date:</dt> <dd>{formatDateTime(email.at)}</dd>
            </div>
            <div>
              <dt>Subject:</dt> <dd className="font-weight-bold">{email.subject}</dd>
            </div>
          </dl>
          <EmailFrame html={email.html} title="Assignment email" />
        </>
      ) : null}
    </Modal>
  );
}
