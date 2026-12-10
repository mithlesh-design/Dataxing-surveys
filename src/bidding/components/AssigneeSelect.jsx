import { useState } from 'react';
import { biddingApi } from '../api/biddingApi';
import { BID_OWNERS, UNASSIGNED } from '../constants';
import { useApp } from '../../context/AppContext';

// Inline "Assigned To" dropdown (Bids Q rows and the bid info card). Saves as soon as it changes.
export default function AssigneeSelect({ bid, onChanged, className = '', id }) {
  const { toast, currentUser } = useApp();
  const [saving, setSaving] = useState(false);

  const change = async (e) => {
    const next = e.target.value === UNASSIGNED ? '' : e.target.value;
    if (next === (bid.assignedTo || '')) return;
    setSaving(true);
    try {
      const saved = await biddingApi.assign(bid.id, next, currentUser.name);
      toast('success', next ? `${bid.code} assigned to ${next}.` : `${bid.code} is now unassigned.`);
      onChanged(saved);
    } catch (err) {
      toast('error', `Could not reassign: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`dx-status-cell ${className}`}>
      <select
        id={id}
        className="form-control form-control-sm dx-status-select"
        value={bid.assignedTo || UNASSIGNED}
        onChange={change}
        disabled={saving}
        aria-label={`Assigned to for ${bid.code}`}
      >
        {BID_OWNERS.map((n) => (
          <option key={n}>{n}</option>
        ))}
        <option value={UNASSIGNED}>Unassigned</option>
      </select>
      {saving ? <span className="spinner-border spinner-border-sm text-secondary dx-status-spinner" role="status" /> : null}
    </div>
  );
}
