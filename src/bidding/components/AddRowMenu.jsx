import { useEffect, useRef, useState } from 'react';
import { CUSTOM_ROW_TYPES, rowTypeName } from '../specs';

// "+ Add Row" button with the row types a user can add to the Specs matrix; amounts are in the bid's `currency`.
export default function AddRowMenu({ onAdd, currency, disabled = false, disabledTitle }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="dx-dropdown" ref={ref}>
      <button
        type="button"
        className="btn btn-outline-primary btn-sm"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        title={disabled ? disabledTitle : undefined}
        aria-haspopup="true"
        aria-expanded={open}
      >
        + Add Row
      </button>
      {open ? (
        <div className="dx-menu dx-bid-row-menu" role="menu">
          <div className="dx-menu-header">Add a row to every target group</div>
          {CUSTOM_ROW_TYPES.map((t) => (
            <button
              key={t.type}
              type="button"
              role="menuitem"
              className="dx-menu-item dx-bid-row-menu-item"
              onClick={() => {
                onAdd(t.type);
                setOpen(false);
              }}
            >
              <strong>{rowTypeName(t.type, currency)}</strong>
              <small>{t.hint}</small>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
