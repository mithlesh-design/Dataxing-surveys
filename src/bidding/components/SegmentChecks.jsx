import { SEGMENTS, normalizeSegments } from '../constants';
import { Check } from '../../components/ui/FormBits';

// Audience segments as check boxes: B2B, B2C or both. `value` is a list of SEGMENTS.
export default function SegmentChecks({ id, value, onChange, disabled = false, label = 'Segment', className = '' }) {
  return (
    <div className={`dx-bid-checks ${className}`} role="group" aria-label={label}>
      {SEGMENTS.map((s) => (
        <Check
          key={s}
          id={`${id}-${s.toLowerCase()}`}
          label={s}
          checked={value.includes(s)}
          disabled={disabled}
          onChange={(on) => onChange(normalizeSegments(on ? [...value, s] : value.filter((v) => v !== s)))}
        />
      ))}
    </div>
  );
}
