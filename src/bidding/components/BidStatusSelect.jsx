import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { biddingApi } from '../api/biddingApi';
import { ASSIGN_FIRST, BID_STATUS, BID_STATUSES, isClosedBid, needsReason } from '../constants';
import { bidPath } from '../paths';
import { useApp } from '../../context/AppContext';
import { SALES_READ_ONLY, canEditBids } from '../../data/users';
import { ButtonSpinner } from '../../components/ui/States';
import CloseBidModal, { ReasonChoices, reasonOf, reasonState } from './CloseBid';
import ReopenBidModal from './ReopenBid';

const POPOVER_WIDTH = 270;

// Changes the reason of a bid already marked Bid Lost / Rejected / Passed, anchored to its status dropdown.
// Rendered in a portal with fixed positioning so scrolling table containers do not clip it.
function ReasonPopover({ anchor, status, initialReason, saving, onSave, onCancel }) {
  const [value, setValue] = useState(() => reasonState(initialReason));
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  const reason = reasonOf(value);
  const name = `reason-${status.replace(/[^a-z0-9]+/gi, '-')}`;

  useLayoutEffect(() => {
    const place = () => {
      if (!anchor) return;
      const r = anchor.getBoundingClientRect();
      const height = ref.current ? ref.current.offsetHeight : 240;
      let top = r.bottom + 6;
      if (top + height > window.innerHeight - 8) top = Math.max(8, r.top - height - 6);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - POPOVER_WIDTH - 8));
      setPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);

  useEffect(() => {
    ref.current?.querySelector('input')?.focus();
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target) && e.target !== anchor) onCancelRef.current();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancelRef.current();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={ref}
      className="card shadow dx-bid-popover"
      role="dialog"
      aria-label={`Reason for ${status}`}
      style={{ top: pos ? pos.top : -9999, left: pos ? pos.left : -9999, width: POPOVER_WIDTH }}
    >
      <form
        className="card-body p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason && !saving) onSave(reason);
        }}
      >
        <div className="dx-bid-popover-title">Why was this bid lost, rejected or passed?</div>
        <ReasonChoices name={name} value={value} onChange={setValue} disabled={saving} />
        <div className="d-flex justify-content-end mt-3">
          <button type="button" className="btn btn-light btn-sm mr-1" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={!reason || saving}>
            {saving ? <ButtonSpinner /> : null}
            Save
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

/**
 * Inline bid status dropdown (Bids Q rows and the workspace header).
 * Bid Lost / Rejected / Passed opens CloseBidModal (reason, and the email to the client); its reason can be changed
 * afterwards from the reason under the dropdown. Another status reopens a closed bid (ReopenBidModal: the reason is
 * kept). Ordered is only reachable through Raise Order on the Project tab. An unassigned bid's status cannot change:
 * assignment comes first.
 */
export default function BidStatusSelect({ bid, onChanged, label, className = '', reasonStyle = 'text' }) {
  const navigate = useNavigate();
  const { toast, confirm, currentUser } = useApp();
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState(null);
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(null);
  const selectRef = useRef(null);
  const readOnly = !canEditBids(currentUser);
  const unassigned = !bid.assignedTo;

  const save = async (status, reason = '') => {
    setSaving(true);
    try {
      const saved = await biddingApi.setStatus(bid.id, status, reason, currentUser.name);
      toast('success', `${bid.code} is now ${status}${reason ? ` (${reason})` : ''}.`);
      setPending(null);
      onChanged(saved);
    } catch (err) {
      toast('error', `Could not update status: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const change = async (e) => {
    const next = e.target.value;
    setPending(null);
    if (next === bid.status) return;
    if (needsReason(next)) {
      setClosing(true);
      return;
    }
    if (isClosedBid(bid)) {
      if (next === BID_STATUS.ORDERED && !bid.orderCount) {
        toast('warning', `${bid.code} has no order. Reopen it as ${BID_STATUS.IN_PROGRESS} first, then raise its order on the Project tab.`);
        return;
      }
      setReopening(next);
      return;
    }
    if (next === BID_STATUS.ORDERED && !bid.orderCount) {
      const ok = await confirm({
        title: 'Raise an order first',
        message: (
          <>
            A bid becomes <strong>Ordered</strong> when its order is raised to the PM team, which also creates the DXD project ID.
            Open the Project tab of <strong>{bid.code}</strong> to raise it?
          </>
        ),
        confirmText: 'Open Project tab',
      });
      if (ok) navigate(bidPath(bid.id, 'project'), { state: { focusOrder: Date.now() } });
      return;
    }
    save(next);
  };

  const reason = bid.statusReason ? (
    <button
      type="button"
      className={reasonStyle === 'badge' ? 'badge badge-light dx-bid-reason-badge dx-bid-reason-btn' : 'dx-bid-reason-text'}
      title={readOnly ? SALES_READ_ONLY : 'Change reason'}
      disabled={readOnly}
      onClick={() => setPending(bid.status)}
    >
      {bid.statusReason}
    </button>
  ) : null;

  return (
    <div className={`dx-status-cell ${className}`} title={readOnly ? SALES_READ_ONLY : unassigned ? ASSIGN_FIRST : undefined}>
      {label ? <span className="dx-status-label">{label}</span> : null}
      <select
        ref={selectRef}
        className="form-control form-control-sm dx-status-select"
        value={closing ? BID_STATUS.CLOSED : pending || bid.status}
        onChange={change}
        disabled={saving || readOnly || unassigned}
        aria-label={`Status of ${bid.code}`}
      >
        {BID_STATUSES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {saving && !pending ? <span className="spinner-border spinner-border-sm text-secondary dx-status-spinner" role="status" /> : null}
      {reason}
      {pending ? (
        <ReasonPopover
          key={pending}
          anchor={selectRef.current}
          status={pending}
          initialReason={pending === bid.status ? bid.statusReason : ''}
          saving={saving}
          onSave={(r) => save(pending, r)}
          onCancel={() => setPending(null)}
        />
      ) : null}
      {reopening ? (
        <ReopenBidModal
          bid={bid}
          status={reopening}
          onClose={() => setReopening(null)}
          onSaved={(saved) => {
            setReopening(null);
            onChanged(saved);
          }}
        />
      ) : null}
      {closing ? (
        <CloseBidModal
          bid={bid}
          onClose={() => setClosing(false)}
          onSaved={(saved) => {
            setClosing(false);
            onChanged(saved);
          }}
        />
      ) : null}
    </div>
  );
}
