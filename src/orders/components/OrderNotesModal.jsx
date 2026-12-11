import { useEffect, useRef, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { biddingApi } from '../../bidding/api/biddingApi';
import { MAX_ORDER_NOTES_LENGTH } from '../../bidding/constants';

// Edit the PM notes of an order (they start as the "Notes for PM" entered when the order was raised).
export default function OrderNotesModal({ order, onClose, onSaved }) {
  const { toast, currentUser } = useApp();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!order) return undefined;
    setText(order.notes || '');
    setError('');
    // The modal focuses its dialog when it opens; move focus to the notes right after.
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [order]);

  const close = () => {
    if (!saving) onClose();
  };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const saved = await biddingApi.setOrderNotes(order.id, text, currentUser.name);
      toast('success', `PM notes for ${order.projectId} saved.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const unchanged = text.trim() === (order?.notes || '');

  return (
    <Modal
      show={Boolean(order)}
      onClose={close}
      title={order ? `PM Notes · ${order.projectId}` : 'PM Notes'}
      closeOnBackdrop={!saving}
      footer={
        <>
          <button type="submit" form="order-notes-form" className="btn btn-primary" disabled={saving || unchanged}>
            {saving ? <ButtonSpinner /> : null}
            Save Notes
          </button>
          <button type="button" className="btn btn-outline-secondary" onClick={close} disabled={saving}>
            Cancel
          </button>
        </>
      }
    >
      {order ? (
        <form id="order-notes-form" onSubmit={save} noValidate>
          <label htmlFor="order-pm-notes" className="sr-only">
            PM notes
          </label>
          <textarea
            id="order-pm-notes"
            ref={inputRef}
            className={`form-control ${error ? 'is-invalid' : ''}`}
            rows={5}
            maxLength={MAX_ORDER_NOTES_LENGTH}
            placeholder="e.g. soft launch 10% first, client wants daily updates"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={saving}
          />
          {error ? <div className="invalid-feedback">{error}</div> : null}
          <small className="form-text text-muted text-right">
            {text.length} / {MAX_ORDER_NOTES_LENGTH}
          </small>
        </form>
      ) : null}
    </Modal>
  );
}
