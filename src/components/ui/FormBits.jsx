export function Field({ label, required, hint, error, htmlFor, className = '', children, labelClassName = '' }) {
  return (
    <div className={`form-group dx-field ${className}`}>
      {label ? (
        <label htmlFor={htmlFor} className={labelClassName}>
          {label}
          {required ? '*' : ''}
          {hint ? <small className="dx-hint"> {hint}</small> : null}
        </label>
      ) : null}
      {children}
      {error ? <div className="invalid-feedback d-block">{error}</div> : null}
    </div>
  );
}

export function Check({ id, label, checked, onChange, className = '', disabled, labelClassName = '' }) {
  return (
    <div className={`dx-check ${className}`}>
      <input id={id} type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
    </div>
  );
}

export function RadioGroup({ name, options, value, onChange, className = '' }) {
  return (
    <div className={`dx-radio-group ${className}`} role="radiogroup">
      {options.map((opt) => {
        const val = typeof opt === 'string' ? opt : opt.value;
        const label = typeof opt === 'string' ? opt : opt.label;
        const id = `${name}-${val}`.replace(/\s+/g, '-');
        return (
          <div className="dx-radio" key={val}>
            <input id={id} type="radio" name={name} checked={value === val} onChange={() => onChange(val)} />
            <label htmlFor={id}>{label}</label>
          </div>
        );
      })}
    </div>
  );
}

// react-select styles tuned to sit next to Bootstrap .form-control inputs.
export const selectStyles = (hasError = false) => ({
  control: (base, state) => ({
    ...base,
    minHeight: 38,
    borderRadius: 4,
    borderColor: hasError ? '#dc3545' : state.isFocused ? '#80bdff' : '#ced4da',
    boxShadow: state.isFocused ? (hasError ? '0 0 0 0.2rem rgba(220,53,69,.25)' : '0 0 0 0.2rem rgba(0,123,255,.25)') : 'none',
    '&:hover': { borderColor: hasError ? '#dc3545' : state.isFocused ? '#80bdff' : '#b8bfc6' },
    fontSize: 15,
  }),
  // Text starts 13px inside the outer edge, like .form-control. The arrow ends 13px from the right edge too:
  // 8px indicator padding + 4px of whitespace inside react-select's 20px chevron icon + the 1px border.
  valueContainer: (base) => ({ ...base, padding: '2px 10px' }),
  placeholder: (base) => ({ ...base, color: '#6c757d' }),
  menu: (base) => ({ ...base, zIndex: 30, fontSize: 15 }),
  menuPortal: (base) => ({ ...base, zIndex: 2000 }),
  multiValue: (base) => ({ ...base, backgroundColor: '#e6e6e6' }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected ? '#007bff' : state.isFocused ? '#deebff' : 'white',
    color: state.isSelected ? 'white' : '#212529',
  }),
});

export const selectPortalProps = {
  menuPortalTarget: typeof document !== 'undefined' ? document.body : undefined,
  menuPosition: 'fixed',
};
