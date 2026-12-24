import { useState } from 'react';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { formatLogWhen } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';

/**
 * Internal notes (point 16): Sales and the PM team talk about a bid or one of its orders here. Notes never go to the
 * client. The other side is notified. `bid` needs { id, code, internalNotes, orders }; with `orderId`, notes are
 * written for that order and the list shows its notes and the bid's general ones. `onSaved(bid)` gets the bid.
 */
export default function InternalNotes({ bid, orderId = null, onSaved, className = 'card dx-inner-card mb-4', compact = false }) {
  const { toast, currentUser } = useApp();
  const [text, setText] = useState('');
  const [target, setTarget] = useState(orderId || '');
  const [saving, setSaving] = useState(false);
  const orders = bid.orders || [];
  const order = orderId ? orders.find((o) => o.id === orderId) : null;
  const notes = (bid.internalNotes || [])
    .filter((n) => !orderId || !n.orderId || n.orderId === orderId)
    .slice()
    .sort((a, b) => (a.at < b.at ? 1 : -1));

  const add = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSaving(true);
    try {
      const saved = await biddingApi.addInternalNote(bid.id, { text, orderId: target || null }, currentUser.name);
      setText('');
      toast('success', 'Note added. The other team was notified.');
      onSaved?.(saved);
    } catch (err) {
      toast('error', `The note was not added: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={className}>
      <div className={compact ? '' : 'card-body'}>
        <h6 className="dx-section-title d-flex align-items-center justify-content-between">
          <span>Internal notes</span>
          <small className="text-muted font-weight-normal">Sales &amp; PM only</small>
        </h6>
        <form onSubmit={add} className="dx-notes-form">
          <label htmlFor={`note-${bid.id}-${orderId || 'bid'}`} className="sr-only">
            Internal note
          </label>
          <textarea
            id={`note-${bid.id}-${orderId || 'bid'}`}
            className="form-control form-control-sm"
            rows={2}
            maxLength={2000}
            placeholder={order ? `Note on ${order.projectId} for Sales / PM…` : 'Note for the Sales / PM team (not sent to the client)…'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={saving}
          />
          <div className="d-flex align-items-center justify-content-between mt-2">
            {!orderId && orders.length ? (
              <select className="form-control form-control-sm dx-notes-target" value={target} onChange={(e) => setTarget(e.target.value)} disabled={saving} aria-label="Note about">
                <option value="">About the bid {bid.code}</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    About order {o.projectId}
                  </option>
                ))}
              </select>
            ) : (
              <span />
            )}
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !text.trim()}>
              {saving ? <ButtonSpinner /> : null}
              Add Note
            </button>
          </div>
        </form>
        {notes.length ? (
          <ul className="list-unstyled mb-0 mt-3 dx-notes">
            {notes.map((n) => (
              <li key={n.id} className={`dx-note dx-note-${n.role === 'PM' ? 'pm' : 'sales'}`}>
                <div className="d-flex justify-content-between">
                  <strong className="small">
                    {n.who} <span className="text-muted font-weight-normal">· {n.role}</span>
                  </strong>
                  <small className="text-muted">{formatLogWhen(n.at)}</small>
                </div>
                {n.projectId ? <span className="badge badge-light dx-note-ref">{n.projectId}</span> : null}
                <div className="small dx-note-text">{n.text}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small text-muted mb-0 mt-3">No notes yet.</p>
        )}
      </div>
    </div>
  );
}
