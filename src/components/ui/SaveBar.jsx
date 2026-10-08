import { ButtonSpinner } from './States';

// Sticky action bar for inline-edited pages: shows unsaved/invalid state with Discard + Save.
export default function SaveBar({ dirty, saving, errorCount, onSave, onDiscard, onShowErrors, saveLabel = 'Save changes' }) {
  let status;
  if (saving) status = <span>Saving&hellip;</span>;
  else if (dirty && errorCount)
    status = (
      <span>
        <span className="dx-savebar-dot dx-savebar-dot-danger" />
        {errorCount} field{errorCount === 1 ? '' : 's'} need{errorCount === 1 ? 's' : ''} attention.{' '}
        <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={onShowErrors}>
          Show me
        </button>
      </span>
    );
  else if (dirty)
    status = (
      <span>
        <span className="dx-savebar-dot" />
        Unsaved changes
      </span>
    );
  else status = <span className="text-muted">All changes saved</span>;

  return (
    <div className={`dx-savebar ${dirty ? 'dirty' : ''}`} role="region" aria-label="Save changes">
      <div className="dx-savebar-status" aria-live="polite">
        {status}
      </div>
      <div className="dx-savebar-actions">
        <button type="button" className="btn btn-light mr-2" onClick={onDiscard} disabled={!dirty || saving}>
          Discard
        </button>
        <button type="button" className="btn btn-primary rounded-pill px-3" onClick={onSave} disabled={!dirty || saving || errorCount > 0}>
          {saving ? <ButtonSpinner /> : null}
          {saveLabel}
        </button>
      </div>
    </div>
  );
}
