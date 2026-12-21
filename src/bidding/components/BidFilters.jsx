import { filterError } from '../../components/surveys/SurveyFilters';
import { ButtonSpinner } from '../../components/ui/States';
import { BID_OWNERS, BID_STATUSES, SEGMENTS, UNASSIGNED } from '../constants';

export const EMPTY_BID_FILTERS = {
  startDate: '',
  endDate: '',
  assignedTo: '',
  segment: '',
  status: '',
  search: '',
};

// Filter card for the Bids Q, using the same grid, labels and buttons as the Surveys filter card.
export default function BidFilters({ values, onChange, onApply, onExport, onClear, exporting, busy }) {
  const set = (key) => (e) => onChange({ ...values, [key]: e.target.value });
  const error = filterError(values);
  const submit = (e) => {
    e.preventDefault();
    if (!error) onApply();
  };

  return (
    <form className="jumbotron bg-white p-3 border shadow-sm dx-filter-card" onSubmit={submit} noValidate>
      <div className="mb-3">Filter</div>
      <div className="form-row">
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="bf-start">Start Date</label>
          <input id="bf-start" type="date" className="form-control" value={values.startDate} onChange={set('startDate')} />
        </div>
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="bf-end">End Date</label>
          <input
            id="bf-end"
            type="date"
            className={`form-control ${error ? 'is-invalid' : ''}`}
            value={values.endDate}
            min={values.startDate || undefined}
            onChange={set('endDate')}
          />
          {error ? <div className="invalid-feedback">{error}</div> : null}
        </div>
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="bf-owner">Assigned To</label>
          <select id="bf-owner" className="form-control" value={values.assignedTo} onChange={set('assignedTo')}>
            <option value="">--Choose--</option>
            {BID_OWNERS.map((n) => (
              <option key={n}>{n}</option>
            ))}
            <option value={UNASSIGNED}>Unassigned</option>
          </select>
        </div>
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="bf-segment">Segment</label>
          <select id="bf-segment" className="form-control" value={values.segment} onChange={set('segment')}>
            <option value="">--Choose--</option>
            {SEGMENTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-row">
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="bf-status">Status</label>
          <select id="bf-status" className="form-control" value={values.status} onChange={set('status')}>
            <option value="">--Choose--</option>
            {BID_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="col-6 col-lg-9 dx-filter-field">
          <label htmlFor="bf-search">Bid ID / Client Search</label>
          <input
            id="bf-search"
            className="form-control"
            placeholder="e.g. DXQ-12345, DXD-7192, client name, subject or sender email"
            value={values.search}
            onChange={set('search')}
          />
        </div>
      </div>
      <div className="dx-filter-actions">
        <button type="submit" className="btn btn-success" disabled={!!error || busy}>
          Filter Bids
        </button>
        <button type="button" className="btn btn-info ml-1" onClick={onExport} disabled={exporting}>
          {exporting ? <ButtonSpinner /> : null}
          Export
        </button>
        <button type="button" className="btn btn-danger ml-1" onClick={onClear} disabled={busy}>
          Clear Filter
        </button>
      </div>
    </form>
  );
}
