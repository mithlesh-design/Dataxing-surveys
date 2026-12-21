import { useState } from 'react';
import { biddingApi } from '../api/biddingApi';
import { segmentLabel } from '../constants';
import { useApp } from '../../context/AppContext';
import { canEditBids } from '../../data/users';
import SegmentChecks from './SegmentChecks';

// "Segment" check boxes of the bid info card. Saves as soon as it changes, like AssigneeSelect, for every target
// group of the bid (the Specs tab sets them per target group).
export default function SegmentSelect({ bid, onChanged, id }) {
  const { toast, confirm, currentUser } = useApp();
  const [saving, setSaving] = useState(false);

  const change = async (next) => {
    if (!next.length) {
      toast('warning', 'A bid needs at least one segment.');
      return;
    }
    const groups = (bid.specs?.columns || []).map((c) => segmentLabel(c.segments));
    if (new Set(groups).size > 1) {
      const ok = await confirm({
        title: 'Change every target group?',
        message: (
          <>
            The target groups of <strong>{bid.code}</strong> have different segments. This sets all of them to <strong>{segmentLabel(next)}</strong>. To
            change one group only, use the Specs tab.
          </>
        ),
        confirmText: 'Change all',
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      const saved = await biddingApi.setSegments(bid.id, next, currentUser.name);
      toast('success', `${bid.code} segment changed to ${segmentLabel(next)}.`);
      onChanged(saved);
    } catch (err) {
      toast('error', `Could not change the segment: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return <SegmentChecks id={id} value={bid.segments} onChange={change} disabled={saving || !canEditBids(currentUser)} label={`Segment for ${bid.code}`} />;
}
