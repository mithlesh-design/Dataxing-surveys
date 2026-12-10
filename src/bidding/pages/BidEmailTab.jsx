import { useOutletContext } from 'react-router-dom';
import EmailThread from '../components/EmailThread';
import ReplyComposer from '../components/ReplyComposer';
import { BidActivityCard, BidInfoCard } from '../components/BidSideCards';
import useNow from '../hooks/useNow';

// Tab 1: the synced email thread with an inline composer, plus the bid's details and activity.
export default function BidEmailTab() {
  const { bid, setBid, basePath, savedSpecs, specsDraft, specsDirty, reply, setReply } = useOutletContext();
  const now = useNow();

  return (
    <div className="row">
      <div className="col-lg-8">
        <EmailThread
          bid={bid}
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
