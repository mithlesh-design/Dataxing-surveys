import { DEFAULT_SALES_CC } from '../constants';
import { isSalesCc, parseEmailList } from '../format';

const LockIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M18 8h-1V6A5 5 0 0 0 7 6v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zm-6 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3.1-9H8.9V6a3.1 3.1 0 0 1 6.2 0v2z" />
  </svg>
);

/**
 * CC field of every Bidding email: the DataXing Sales DL (DEFAULT_SALES_CC) as a locked chip that cannot be
 * removed, then free input for more addresses. `value` holds only the extra addresses; the sales DL is added on
 * save / send. The chip is left out when `to` already has the sales DL.
 */
export default function SalesCcField({ id, to = '', value, onChange, onBlur, invalid, small = false }) {
  const salesInTo = parseEmailList(to).some(isSalesCc);
  return (
    <div
      className={`dx-cc-box form-control ${small ? 'form-control-sm' : 'dx-cc-box-lg'} ${invalid ? 'is-invalid' : ''}`}
      onClick={(e) => e.currentTarget.querySelector('input')?.focus()}
      role="presentation"
    >
      {salesInTo ? null : (
        <span className="dx-cc-chip" title={`${DEFAULT_SALES_CC} (DataXing Sales) is copied on every bid and cannot be removed.`}>
          <LockIcon />
          {DEFAULT_SALES_CC}
          <span className="sr-only"> (always copied, cannot be removed)</span>
        </span>
      )}
      <input
        id={id}
        className="dx-cc-input"
        placeholder="Add more, separate with commas"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        aria-invalid={invalid || undefined}
      />
    </div>
  );
}
