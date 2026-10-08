export function Spinner({ label = 'Loading…', small = false, className = '' }) {
  return (
    <div className={`dx-spinner ${className}`} role="status">
      <span className={`spinner-border ${small ? 'spinner-border-sm' : ''} text-primary`} />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function EmptyState({ message = 'No data is available' }) {
  return <div className="alert alert-info mb-0 dx-empty">{message}</div>;
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="alert alert-danger mb-0 d-flex align-items-center justify-content-between flex-wrap" role="alert">
      <span className="mr-3">{message || 'Something went wrong.'}</span>
      {onRetry ? (
        <button type="button" className="btn btn-outline-danger btn-sm" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function ButtonSpinner() {
  return <span className="spinner-border spinner-border-sm mr-1" role="status" aria-hidden="true" />;
}
