import { FILTER_COUNTRIES, PM_NAMES, SURVEY_STATUSES } from '../../data/constants';
import { ButtonSpinner } from '../ui/States';

export const EMPTY_FILTERS = {
  startDate: '',
  endDate: '',
  pmName: '',
  status: '',
  projectName: '',
  projectId: '',
  clientName: '',
  surveyUniqueId: '',
  country: '',
};

export const filterError = (f) =>
  f.startDate && f.endDate && f.endDate < f.startDate ? 'End Date must be on or after the Start Date.' : '';

export default function SurveyFilters({
  title,
  values,
  onChange,
  onApply,
  onExport,
  onClear,
  exporting,
  showUniqueId,
  showStatus = true,
  busy,
}) {
  const set = (key) => (e) => onChange({ ...values, [key]: e.target.value });
  const error = filterError(values);
  const submit = (e) => {
    e.preventDefault();
    if (!error) onApply();
  };
  const textCol = showUniqueId ? 'col-6 col-lg' : 'col-6 col-lg-3';
  const topCol = showStatus ? 'col-6 col-lg-3' : 'col-6 col-lg-4';

  return (
    <form className="jumbotron bg-white p-3 border shadow-sm dx-filter-card" onSubmit={submit} noValidate>
      <div className="mb-3">{title}</div>
      <div className="form-row">
        <div className={`${topCol} dx-filter-field`}>
          <label htmlFor="f-start">Start Date</label>
          <input id="f-start" type="date" className="form-control" value={values.startDate} onChange={set('startDate')} />
        </div>
        <div className={`${topCol} dx-filter-field`}>
          <label htmlFor="f-pm">PM Name</label>
          <select id="f-pm" className="form-control" value={values.pmName} onChange={set('pmName')}>
            <option value="">--Choose--</option>
            {PM_NAMES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </div>
        <div className={`${topCol} dx-filter-field`}>
          <label htmlFor="f-end">End Date</label>
          <input
            id="f-end"
            type="date"
            className={`form-control ${error ? 'is-invalid' : ''}`}
            value={values.endDate}
            min={values.startDate || undefined}
            onChange={set('endDate')}
          />
          {error ? <div className="invalid-feedback">{error}</div> : null}
        </div>
        {showStatus ? (
          <div className={`${topCol} dx-filter-field`}>
            <label htmlFor="f-type">Type</label>
            <select id="f-type" className="form-control" value={values.status} onChange={set('status')}>
              <option value="">--Choose--</option>
              {SURVEY_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      <div className="form-row">
        <div className={`${textCol} dx-filter-field`}>
          <label htmlFor="f-name">Project Name</label>
          <input id="f-name" className="form-control" placeholder="Enter..." value={values.projectName} onChange={set('projectName')} />
        </div>
        <div className={`${textCol} dx-filter-field`}>
          <label htmlFor="f-pid">Project ID</label>
          <input id="f-pid" className="form-control" placeholder="Enter..." value={values.projectId} onChange={set('projectId')} />
        </div>
        <div className={`${textCol} dx-filter-field`}>
          <label htmlFor="f-client">Client Name</label>
          <input id="f-client" className="form-control" placeholder="Enter..." value={values.clientName} onChange={set('clientName')} />
        </div>
        {showUniqueId ? (
          <div className={`${textCol} dx-filter-field`}>
            <label htmlFor="f-uid">Survey Unique Id</label>
            <input
              id="f-uid"
              className="form-control"
              placeholder="Enter..."
              inputMode="numeric"
              value={values.surveyUniqueId}
              onChange={set('surveyUniqueId')}
            />
          </div>
        ) : null}
        <div className={`${showUniqueId ? 'col-12 col-lg' : 'col-6 col-lg-3'} dx-filter-field`}>
          <label htmlFor="f-country">Country</label>
          <select id="f-country" className="form-control" value={values.country} onChange={set('country')}>
            <option value="">--Choose--</option>
            {FILTER_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="dx-filter-actions">
        <button type="submit" className="btn btn-success" disabled={!!error || busy}>
          Filter Surveys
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
