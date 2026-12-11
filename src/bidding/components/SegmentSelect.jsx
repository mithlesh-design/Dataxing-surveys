import { useState } from 'react';
import { biddingApi } from '../api/biddingApi';
import { SEGMENTS } from '../constants';
import { useApp } from '../../context/AppContext';

// Inline "Segment" dropdown for the bid info card. Saves as soon as it changes, like AssigneeSelect.
export default function SegmentSelect({ bid, onChanged, className = '', id }) {
  const { toast, currentUser } = useApp();
  const [saving, setSaving] = useState(false);

  const change = async (e) => {
    const next = e.target.value;
    if (next === bid.segment) return;
    setSaving(true);
    try {
      const saved = await biddingApi.setSegment(bid.id, next, currentUser.name);
      toast('success', `${bid.code} segment changed to ${next}.`);
      onChanged(saved);
    } catch (err) {
      toast('error', `Could not change the segment: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`dx-status-cell ${className}`}>
      <select
        id={id}
        className="form-control form-control-sm dx-status-select"
        value={bid.segment}
        onChange={change}
        disabled={saving}
        aria-label={`Segment for ${bid.code}`}
      >
        {SEGMENTS.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {saving ? <span className="spinner-border spinner-border-sm text-secondary dx-status-spinner" role="status" /> : null}
    </div>
  );
}
