import { useOutletContext } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import EmailThread from '../components/EmailThread';
import ReplyComposer from '../components/ReplyComposer';
import { BidActivityCard, BidInfoCard } from '../components/BidSideCards';
import useNow from '../hooks/useNow';
import { buildReply, isReplyDirty } from '../reply';

// Tab 1: the synced email thread with an inline composer, plus the bid's details and activity.
export default function BidEmailTab() {
  const { bid, setBid, basePath, savedSpecs, specsDraft, specsDirty, reply, setReply } = useOutletContext();
  const now = useNow();
  const { confirm, currentUser } = useApp();

  // "Forward" on any email of the thread opens the composer with that email (a draft being written is
  // replaced only after confirming).
  const forwardMessage = async (message) => {
    if (isReplyDirty(reply)) {
      const ok = await confirm({
        title: 'Replace your draft?',
        message: 'Forwarding this email replaces the message you are writing.',
        confirmText: 'Replace',
        variant: 'danger',
      });
      if (!ok) return;
    }
    setReply(buildReply('forward', bid, currentUser.name, specsDraft, message));
  };

  return (
    <div className="row">
      <div className="col-lg-8">
        <EmailThread
          bid={bid}
          onForward={forwardMessage}
          footer={<ReplyComposer bid={bid} reply={reply} setReply={setReply} specs={specsDraft} specsDirty={specsDirty} onSent={setBid} />}
        />
      </div>
      <div className="col-lg-4">
        <BidInfoCard bid={bid} savedSpecs={savedSpecs} onChanged={setBid} specsPath={`${basePath}/specs`} now={now} />
        <BidActivityCard bid={bid} />
      </div>
    </div>
  );
}
