import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Bootstrap 4 modal markup driven by React. Supports stacking (e.g. Add Partner over Edit Survey):
// only the topmost modal reacts to Escape, and each level sits above the previous backdrop.
const stack = [];

export default function Modal({
  show,
  onClose,
  title,
  headerExtra,
  size,
  centered = true,
  children,
  footer,
  bodyClassName = '',
  dialogClassName = '',
  closeOnBackdrop = true,
  labelledBy,
}) {
  const id = useId();
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!show) return undefined;
    stack.push(id);
    setLevel(stack.length - 1);
    document.body.classList.add('modal-open');
    const prevFocus = document.activeElement;
    dialogRef.current?.focus();
    const onKey = (e) => {
      // Ignore Escape already handled by a child (e.g. closing a react-select menu).
      if (e.key === 'Escape' && !e.defaultPrevented && stack[stack.length - 1] === id) {
        e.stopPropagation();
        onCloseRef.current?.();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
      if (!stack.length) document.body.classList.remove('modal-open');
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    };
  }, [show, id]);

  if (!show) return null;
  const zBase = 1050 + level * 20;
  const titleId = labelledBy || `${id}-title`;

  return createPortal(
    <>
      <div className="modal-backdrop fade show" style={{ zIndex: zBase - 10 }} />
      <div
        className="modal fade show d-block"
        style={{ zIndex: zBase }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={dialogRef}
        onMouseDown={(e) => {
          if (closeOnBackdrop && e.target === e.currentTarget) onClose?.();
        }}
      >
        <div
          className={`modal-dialog ${size ? `modal-${size}` : ''} ${centered ? 'modal-dialog-centered' : ''} ${dialogClassName}`}
          role="document"
        >
          <div className="modal-content">
            <div className="modal-header align-items-center">
              {typeof title === 'string' ? (
                <h5 className="modal-title" id={titleId}>
                  {title}
                </h5>
              ) : (
                <div className="modal-title" id={titleId}>
                  {title}
                </div>
              )}
              <div className="d-flex align-items-center flex-wrap justify-content-end dx-modal-actions">
                {headerExtra}
                <button type="button" className="close ml-2" aria-label="Close" onClick={onClose}>
                  <span aria-hidden="true">&times;</span>
                </button>
              </div>
            </div>
            <div className={`modal-body ${bodyClassName}`}>{children}</div>
            {footer ? <div className="modal-footer justify-content-start">{footer}</div> : null}
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
