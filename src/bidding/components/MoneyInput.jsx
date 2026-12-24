import { useState } from 'react';
import { amountFrom, amountIn } from '../currency';

/**
 * Number input for an amount stored in USD and shown and typed in the bid's currency at `rate` (1 for USD; see
 * amountIn / amountFrom in currency.js). `value` is the stored amount and `onValue` gets the new one. What is typed
 * stays as typed while the field has focus; once it loses focus the field shows the amount to the cent. The field is
 * off while there is no rate (`rate` NaN), as nothing can be shown in the currency then.
 */
export default function MoneyInput({ value, rate, onValue, disabled = false, placeholder, ...props }) {
  const [typed, setTyped] = useState(null);
  const noRate = !Number.isFinite(rate);
  return (
    <input
      type="number"
      inputMode="decimal"
      {...props}
      value={typed ?? amountIn(value, rate)}
      placeholder={noRate ? '—' : placeholder}
      disabled={disabled || noRate}
      onFocus={() => setTyped(amountIn(value, rate))}
      onChange={(e) => {
        setTyped(e.target.value);
        onValue(amountFrom(e.target.value, rate));
      }}
      onBlur={() => setTyped(null)}
    />
  );
}
