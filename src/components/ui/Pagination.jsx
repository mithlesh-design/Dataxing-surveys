import { useEffect, useState } from 'react';

export const PAGE_SIZES = [10, 20, 30, 40, 50, 100];

export function ViewSize({ value, onChange, id = 'view-size' }) {
  return (
    <div className="dx-view-size">
      <label htmlFor={id} className="mb-0 mr-2">
        View
      </label>
      <select id={id} className="dx-plain-select" value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {PAGE_SIZES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </div>
  );
}

export const rangeLabel = (page, pageSize, total) => {
  if (!total) return '0 of 0';
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return `${from} to ${to} of ${total}`;
};

// "Page : [n] of N   Previous  Next" footer from the reference tables.
export default function Pagination({ page, totalPages, onChange, disabled }) {
  const [draft, setDraft] = useState(String(page));
  useEffect(() => setDraft(String(page)), [page]);
  const pages = Math.max(1, totalPages);

  const commit = () => {
    const n = Number(draft);
    if (Number.isInteger(n) && n >= 1 && n <= pages) {
      if (n !== page) onChange(n);
    } else {
      setDraft(String(page));
    }
  };

  return (
    <div className="dx-pagination">
      <div className="d-flex align-items-center">
        <span className="dx-page-label">Page :</span>
        <input
          className="form-control dx-page-input"
          value={draft}
          inputMode="numeric"
          aria-label="Page number"
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
        <span className="dx-page-of">of {pages}</span>
      </div>
      <div>
        <button type="button" className="btn btn-dark btn-sm mr-1" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </button>
        <button type="button" className="btn btn-dark btn-sm" disabled={disabled || page >= pages} onClick={() => onChange(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
