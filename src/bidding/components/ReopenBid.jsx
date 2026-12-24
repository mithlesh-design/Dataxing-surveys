import { useState } from 'react';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../api/biddingApi';
import { BID_STATUS, REOPEN_REASONS } from '../constants';

const OTHER = '__other';

/**
 * Reopens a bid marked Bid Lost / Rejected / Passed, e.g. when the client revised the targeting or the specs: asks
 * why (kept on the bid's history) and which status it goes back to. `status` preselects it (from the status
 * dropdown). `onSaved(bid)` gets the reopened bid.
 */
export default function ReopenBidModal({ bid, status: initialStatus, onClose, onSaved }) {
  const { toast, currentUser } = useApp();
  const options = [
    BID_STATUS.IN_PROGRESS,
    ...(bid.submittedAt ? [BID_STATUS.SUBMITTED] : []),
    ...(bid.orderCount || bid.orders?.length ? [BID_STATUS.ORDERED] : []),
  ];
  const [status, setStatus] = useState(options.includes(initialStatus) ? initialStatus : BID_STATUS.IN_PROGRESS);
  const [choice, setChoice] = useState(REOPEN_REASONS[0]);
  const [other, setOther] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const reason = choice === OTHER ? other.trim() : choice;

  const save = async () => {
    if (!reason) return;
    setSaving(true);
    setError('');
    try {
      const saved = await biddingApi.reopen(bid.id, { status, reason, note }, currentUser.name);
      toast('success', `${bid.code} reopened as ${status}.`);
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      show
      onClose={saving ? undefined : onClose}
      closeOnBackdrop={!saving}
      title={`Reopen ${bid.code}`}
      footer={
        <>
          <button type="button" className="btn btn-light" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !reason}>
            {saving ? <ButtonSpinner /> : null}
            Reopen Bid
          </button>
        </>
      }
    >
      <p className="small">
        {bid.code} is <strong>{BID_STATUS.CLOSED}</strong>
        {bid.statusReason ? ` (${bid.statusReason})` : ''}. Reopening it opens its Specs and Project steps again, under the same Bid ID and email
        thread. The reason is kept in the bid&rsquo;s history.
      </p>
      <fieldset className="mb-3">
        <legend className="dx-ack-legend">Why is it reopened?</legend>
        <div className="dx-radio-group dx-radio-stack">
        {[...REOPEN_REASONS, OTHER].map((r) => {
          const id = `reopen-${r.replace(/[^a-z0-9]+/gi, '-')}`;
          return (
            <div className="dx-radio" key={r}>
              <input id={id} type="radio" name="reopen-reason" checked={choice === r} onChange={() => setChoice(r)} disabled={saving} />
              <label htmlFor={id}>{r === OTHER ? 'Other…' : r}</label>
            </div>
          );
        })}
        </div>
        {choice === OTHER ? (
          <input
            className="form-control form-control-sm mt-1"
            placeholder="Type the reason"
            maxLength={80}
            value={other}
            onChange={(e) => setOther(e.target.value)}
            aria-label="Other reason"
            disabled={saving}
            autoFocus
          />
        ) : null}
      </fieldset>
      <div className="form-group">
        <label htmlFor="reopen-note" className="dx-mini-label">
          What changed <span className="text-muted">(optional)</span>
        </label>
        <textarea
          id="reopen-note"
          className="form-control form-control-sm"
          rows={2}
          maxLength={300}
          placeholder="e.g. Targeting widened to children under 16, N=100"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={saving}
        />
      </div>
      <div className="form-group mb-0">
        <label htmlFor="reopen-status" className="dx-mini-label">
          Back to status
        </label>
        <select id="reopen-status" className="form-control form-control-sm" value={status} onChange={(e) => setStatus(e.target.value)} disabled={saving}>
          {options.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {error ? (
        <div className="alert alert-danger small mt-3 mb-0" role="alert">
          The bid was not reopened: {error}
        </div>
      ) : null}
    </Modal>
  );
}
