import { filterError } from '../../components/surveys/SurveyFilters';
import { ButtonSpinner } from '../../components/ui/States';
import { COUNTRIES, PM_NAMES } from '../../data/constants';
import { ORDER_TYPES, UNASSIGNED } from '../../bidding/constants';
import { toYmd } from '../../utils/format';

export const EMPTY_ORDER_FILTERS = {
  startDate: '',
  endDate: '',
  pmName: '',
  orderType: '',
  country: '',
  search: '',
};

const DAY_RANGES = [
  { days: 1, label: 'Today' },
  { days: 3, label: 'Last 3 days' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
];

// The dates of the last `days` days, today included.
const lastDays = (days) => {
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  return { startDate: toYmd(start), endDate: toYmd(new Date()) };
};

// Filter card for the Orders list: same grid, labels and buttons as the Bids Q filter card. The dates are those the
// orders were created on; the quick ranges fill them in and apply. The status is filtered with the pills above the
// table.
export default function OrderFilters({ values, onChange, onApply, onExport, onClear, exporting, busy }) {
  const set = (key) => (e) => onChange({ ...values, [key]: e.target.value });
  const error = filterError(values);
  const submit = (e) => {
    e.preventDefault();
    if (!error) onApply(values);
  };

  return (
    <form className="jumbotron bg-white p-3 border shadow-sm dx-filter-card" onSubmit={submit} noValidate>
      <div className="d-flex align-items-center flex-wrap mb-3">
        <span className="mr-3">Filter</span>
        <span className="dx-ord-ranges" role="group" aria-label="Order created">
          <span className="text-muted small">Order created:</span>
          {DAY_RANGES.map((r) => {
            const range = lastDays(r.days);
            const active = values.startDate === range.startDate && values.endDate === range.endDate;
            return (
              <button
                key={r.days}
                type="button"
                className={`btn btn-sm ${active ? 'btn-dark' : 'btn-outline-secondary'}`}
                aria-pressed={active}
                onClick={() => onApply({ ...values, ...range })}
                disabled={busy}
              >
                {r.label}
              </button>
            );
          })}
        </span>
      </div>
      <div className="form-row">
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="of-start">Start Date</label>
          <input id="of-start" type="date" className="form-control" value={values.startDate} onChange={set('startDate')} />
        </div>
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="of-end">End Date</label>
          <input
            id="of-end"
            type="date"
            className={`form-control ${error ? 'is-invalid' : ''}`}
            value={values.endDate}
            min={values.startDate || undefined}
            onChange={set('endDate')}
          />
          {error ? <div className="invalid-feedback">{error}</div> : null}
        </div>
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="of-pm">Assigned To (PM)</label>
          <select id="of-pm" className="form-control" value={values.pmName} onChange={set('pmName')}>
            <option value="">--Choose--</option>
            {PM_NAMES.map((n) => (
              <option key={n}>{n}</option>
            ))}
            <option value={UNASSIGNED}>Unassigned</option>
          </select>
        </div>
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="of-type">Methodology</label>
          <select id="of-type" className="form-control" value={values.orderType} onChange={set('orderType')}>
            <option value="">--Choose--</option>
            {ORDER_TYPES.map((t) => (
              <option key={t.code} value={t.code}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="form-row">
        <div className="col-6 col-lg-3 dx-filter-field">
          <label htmlFor="of-country">Country</label>
          <select id="of-country" className="form-control" value={values.country} onChange={set('country')}>
            <option value="">--Choose--</option>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
        </div>
        <div className="col-6 col-lg-9 dx-filter-field">
          <label htmlFor="of-search">Order ID / Client Search</label>
          <input
            id="of-search"
            className="form-control"
            placeholder="e.g. DXD-1043, DXQ-12345, client, market (US, India), target group or client email"
            value={values.search}
            onChange={set('search')}
          />
        </div>
      </div>
      <div className="dx-filter-actions">
        <button type="submit" className="btn btn-success" disabled={!!error || busy}>
          Filter Orders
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
