import { useState } from 'react';
import { biddingApi } from '../api/biddingApi';
import { segmentLabel } from '../constants';
import { groupsDroppedBy, isBlankGroup } from '../specs';
import { useApp } from '../../context/AppContext';
import { canEditBids } from '../../data/users';
import SegmentChecks from './SegmentChecks';

// "Segment" check boxes of the bid info card. Saves as soon as it changes, like AssigneeSelect. Each segment has its
// own target group on the Specs tab: ticking one adds its group, unticking one removes the group it leaves empty.
// `specsDraft` is the unsaved Specs draft, if any, so that unsaved values count too. `locked`: a closed bid's
// segments, which belong to its specs, cannot change.
export default function SegmentSelect({ bid, specsDraft, onChanged, id, locked = false }) {
  const { toast, confirm, currentUser } = useApp();
  const [saving, setSaving] = useState(false);

  const change = async (next) => {
    if (!next.length) {
      toast('warning', 'A bid needs at least one segment.');
      return;
    }
    // Removing a target group that already has specs needs a yes.
    const inDraft = (c) => specsDraft?.columns.find((d) => d.id === c.id);
    const dropped = groupsDroppedBy(bid.specs?.columns || [], next).filter((c) => !isBlankGroup(c) || (inDraft(c) && !isBlankGroup(inDraft(c))));
    if (dropped.length) {
      const names = dropped.map((c) => c.label || 'Unnamed target group').join(', ');
      const ok = await confirm({
        title: dropped.length === 1 ? 'Remove target group?' : 'Remove target groups?',
        message: (
          <>
            Unselecting this segment removes <strong>{names}</strong> and {dropped.length === 1 ? 'its' : 'their'} specs from the Specs tab of{' '}
            {bid.code}.
          </>
        ),
        confirmText: 'Remove',
        variant: 'danger',
      });
      if (!ok) return;
    }
    setSaving(true);
    try {
      const saved = await biddingApi.setSegments(bid.id, next, currentUser.name);
      const before = bid.specs?.columns || [];
      const added = saved.specs.columns.filter((c) => !before.some((b) => b.id === c.id)).map((c) => c.label);
      const removed = before.filter((b) => !saved.specs.columns.some((c) => c.id === b.id)).map((b) => b.label || 'Unnamed target group');
      const groups = [added.length && `Target group added in Specs: ${added.join(', ')}.`, removed.length && `Target group removed: ${removed.join(', ')}.`];
      toast('success', [`${bid.code} segment changed to ${segmentLabel(next)}.`, ...groups.filter(Boolean)].join(' '));
      onChanged(saved);
    } catch (err) {
      toast('error', `Could not change the segment: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return <SegmentChecks id={id} value={bid.segments} onChange={change} disabled={saving || locked || !canEditBids(currentUser)} label={`Segment for ${bid.code}`} />;
}
