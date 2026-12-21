import { useState } from 'react';
import { biddingApi } from '../api/biddingApi';
import { BID_OWNERS, UNASSIGNED } from '../constants';
import { useApp } from '../../context/AppContext';
import { ASSIGNMENT_LOCKED, SALES_READ_ONLY, canAssignBid, canEditBids } from '../../data/users';

// Inline "Assigned To" dropdown (Bids Q rows, the bid info card and the Project tab). Saves as soon as it changes.
// Once a bid is assigned, only Managers / TLs can change it; `showLock` also says so below the dropdown.
export default function AssigneeSelect({ bid, onChanged, className = '', id, showLock = false }) {
  const { toast, currentUser } = useApp();
  const [saving, setSaving] = useState(false);
  let lock = '';
  if (!canAssignBid(currentUser, bid)) lock = canEditBids(currentUser) ? ASSIGNMENT_LOCKED : SALES_READ_ONLY;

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
    <>
      <div className={`dx-status-cell ${className}`} title={lock || undefined}>
        <select
          id={id}
          className="form-control form-control-sm dx-status-select"
          value={bid.assignedTo || UNASSIGNED}
          onChange={change}
          disabled={saving || Boolean(lock)}
          aria-label={`Assigned to for ${bid.code}`}
        >
          {BID_OWNERS.map((n) => (
            <option key={n}>{n}</option>
          ))}
          <option value={UNASSIGNED}>Unassigned</option>
        </select>
        {saving ? <span className="spinner-border spinner-border-sm text-secondary dx-status-spinner" role="status" /> : null}
      </div>
      {showLock && lock ? <small className="text-muted d-block mt-1">{lock}</small> : null}
    </>
  );
}
