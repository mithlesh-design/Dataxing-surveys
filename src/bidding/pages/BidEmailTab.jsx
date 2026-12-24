import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../api/biddingApi';
import EmailThread from '../components/EmailThread';
import ReplyComposer from '../components/ReplyComposer';
import { BidActivityCard, BidInfoCard } from '../components/BidSideCards';
import { AckHistoryCard } from '../components/Acknowledge';
import InternalNotes from '../components/InternalNotes';
import useNow from '../hooks/useNow';
import { buildReply, isReplyDirty, isUnreadReply } from '../reply';

// Tab 1: the synced email thread with an inline composer, plus the bid's details and activity.
export default function BidEmailTab() {
  const { bid, setBid, canEdit, unread, basePath, savedSpecs, specsDraft, specsDirty, reply, setReply } = useOutletContext();
  const now = useNow();
  const { confirm, currentUser } = useApp();
  // Replies that were new when they were shown here keep their "New" mark until the tab is left.
  const [fresh, setFresh] = useState([]);

  // Opening the thread marks its client replies as read, which also clears them from the notifications.
  useEffect(() => {
    if (!unread || !canEdit) return;
    const ids = bid.thread.filter((m) => isUnreadReply(m, currentUser.name)).map((m) => m.id);
    setFresh((list) => [...new Set([...list, ...ids])]);
    biddingApi.markThreadRead(bid.id, currentUser.name).catch(() => {}); // they stay unread and are marked next time
  }, [bid, unread, canEdit, currentUser.name]);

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
          newIds={fresh}
          onForward={canEdit ? forwardMessage : undefined}
          footer={
            canEdit ? (
              <ReplyComposer bid={bid} reply={reply} setReply={setReply} specs={specsDraft} savedSpecs={savedSpecs} specsDirty={specsDirty} onSent={setBid} />
            ) : null
          }
        />
      </div>
      <div className="col-lg-4">
        <BidInfoCard bid={bid} savedSpecs={savedSpecs} specsDraft={specsDirty ? specsDraft : null} onChanged={setBid} specsPath={`${basePath}/specs`} now={now} />
        <InternalNotes bid={bid} onSaved={setBid} />
        <AckHistoryCard bid={bid} onSent={setBid} now={now} />
        <BidActivityCard bid={bid} />
      </div>
    </div>
  );
}
