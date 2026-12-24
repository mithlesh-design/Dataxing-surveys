import { useApp } from '../../context/AppContext';
import { MAX_SERVICES } from '../constants';
import { currencyCode, exchangeRate } from '../currency';
import { currencyPrefix, formatMoney } from '../format';
import { specsInCurrency } from '../raiseOrder';
import { isBlankService, newService, sampleTotal, servicesTotal, specsTotal } from '../specs';
import MoneyInput from './MoneyInput';

/**
 * Optional additional services (programming, hosting, data processing...) on the Specs tab. Quoted in a second
 * table under the sample cost, with a Grand Total. Costs and totals are in the bid's currency (stored in USD, see
 * MoneyInput). `onChange` is the specs draft setter.
 */
export default function ServicesEditor({ specs, onChange, errors, disabled }) {
  const { confirm } = useApp();
  const services = specs.services || [];
  const atMax = services.length >= MAX_SERVICES;
  const currency = currencyCode(specs);
  const rate = currency ? exchangeRate(specs) : NaN;
  const priced = specsInCurrency(specs);
  const money = (fn) => (priced ? formatMoney(fn(priced), currency) : '—');
  const costLabel = `Cost (${currency || '—'})`;

  const add = () => {
    if (atMax) return;
    onChange((cur) => ({ ...cur, services: [...(cur.services || []), newService()] }));
  };

  const setService = (id, patch) =>
    onChange((cur) => ({ ...cur, services: cur.services.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  const remove = async (service) => {
    if (!isBlankService(service)) {
      const ok = await confirm({
        title: 'Remove service?',
        message: (
          <>
            Remove <strong>{service.name || 'this service'}</strong> from the quote? This takes effect when you save.
          </>
        ),
        confirmText: 'Remove',
        variant: 'danger',
      });
      if (!ok) return;
    }
    onChange((cur) => ({ ...cur, services: cur.services.filter((s) => s.id !== service.id) }));
  };

  const input = (s, field, props = {}) => {
    const error = errors[`service:${s.id}`]?.[field];
    const label = { name: 'Details', cost: costLabel, timeline: 'Timeline', note: 'Note' }[field];
    const common = {
      className: `form-control form-control-sm ${error ? 'is-invalid' : ''}`,
      'aria-label': `${label} for service ${services.indexOf(s) + 1}`,
      'aria-invalid': error ? true : undefined,
      disabled,
      ...props,
    };
    const control =
      field === 'cost' ? (
        <MoneyInput {...common} value={s.cost} rate={rate} onValue={(cost) => setService(s.id, { cost })} />
      ) : (
        <input {...common} value={s[field]} onChange={(e) => setService(s.id, { [field]: e.target.value })} />
      );
    return (
      <>
        {field === 'cost' ? (
          <div className="input-group input-group-sm flex-nowrap">
            <div className="input-group-prepend">
              <span className="input-group-text">{currencyPrefix(currency).trim() || '—'}</span>
            </div>
            {control}
          </div>
        ) : (
          control
        )}
        {error ? <small className="text-danger d-block">{error}</small> : null}
      </>
    );
  };

  return (
    <div className="card dx-inner-card mb-3">
      <div className="card-body">
        <div className="d-flex justify-content-between align-items-center flex-wrap mb-2 dx-bid-matrix-head">
          <div>
            <h6 className="dx-section-title mb-0">Additional services</h6>
            <small className="text-muted">Optional. Quoted in a second table under the sample cost, with a Grand Total.</small>
          </div>
          <div className="d-flex align-items-center flex-wrap dx-bid-matrix-tools">
            <small className="text-muted">
              {services.length} of {MAX_SERVICES}
            </small>
            <button
              type="button"
              className="btn btn-outline-primary btn-sm"
              onClick={add}
              disabled={atMax || disabled}
              title={atMax ? `Up to ${MAX_SERVICES} services` : undefined}
            >
              + Add Service
            </button>
          </div>
        </div>

        {services.length === 0 ? (
          <p className="text-muted small mb-0 dx-bid-services-empty">
            No additional services. Add programming, hosting or data processing when the client asks for them.
          </p>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm mb-0 dx-bid-services">
              <thead>
                <tr>
                  <th scope="col" className="dx-bid-services-no">
                    S.no
                  </th>
                  <th scope="col">Details</th>
                  <th scope="col" className="dx-bid-services-cost">
                    {costLabel}
                  </th>
                  <th scope="col" className="dx-bid-services-time">
                    Timeline
                  </th>
                  <th scope="col">Note (optional)</th>
                  <th scope="col" className="dx-bid-services-remove">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {services.map((s, i) => (
                  <tr key={s.id}>
                    <td className="dx-bid-services-no">{i + 1}</td>
                    <td>{input(s, 'name', { placeholder: 'e.g. Survey programming (20 mins LOI)' })}</td>
                    <td>{input(s, 'cost', { min: 0, step: '0.01', placeholder: 'e.g. 600' })}</td>
                    <td>{input(s, 'timeline', { placeholder: 'e.g. 2 Days' })}</td>
                    <td>{input(s, 'note', { placeholder: 'Shown as a full-width line under the table' })}</td>
                    <td className="dx-bid-services-remove">
                      <button
                        type="button"
                        className="close"
                        onClick={() => remove(s)}
                        disabled={disabled}
                        aria-label={`Remove service ${i + 1}`}
                        title="Remove service"
                      >
                        &times;
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="dx-total-row">
                  <th scope="row" colSpan={2}>
                    Services total
                  </th>
                  <td colSpan={4}>{money(servicesTotal)}</td>
                </tr>
                <tr className="dx-total-row">
                  <th scope="row" colSpan={2}>
                    Sample total
                  </th>
                  <td colSpan={4}>{money(sampleTotal)}</td>
                </tr>
                <tr className="dx-total-row dx-bid-grand-total">
                  <th scope="row" colSpan={2}>
                    Grand Total ({currency || '—'})
                  </th>
                  <td colSpan={4}>{money(specsTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
