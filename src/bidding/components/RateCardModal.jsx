import Modal from '../../components/ui/Modal';
import { segmentLabel } from '../constants';
import { amountIn, currencyCode, exchangeRate, isForeign, rateLabel } from '../currency';
import { formatMoney } from '../format';
import { IR_BAND_LABELS, LOI_BAND_LABELS, irBandIndex, loiBandIndex, rateCardById } from '../rateCards';
import { specsSegments } from '../specs';

/**
 * Read-only view of the rate card assigned to the bid, with one table per segment its target groups have.
 * Users cannot pick another card here or anywhere else; cells used by the target groups are highlighted.
 * The card is in USD; its CPIs are shown in the bid's currency at the exchange rate, as the matrix suggests them.
 */
export default function RateCardModal({ show, onClose, specs }) {
  const card = rateCardById(specs.rateCardId);
  const code = currencyCode(specs);
  const rate = code ? exchangeRate(specs) : NaN;
  // Until the bid's currency has a rate the card is shown as it is, in USD.
  const converted = isForeign(specs) && Number.isFinite(rate);
  const shown = converted ? code : 'USD';
  const cpi = (v) => formatMoney(converted ? Number(amountIn(String(v), rate)) : v, shown);
  let unit = `CPI in ${shown} by LOI (rows) and incidence rate (columns)`;
  if (converted) unit += `, converted from the USD rate card at ${rateLabel(specs)}`;
  else if (isForeign(specs)) unit += `; enter the exchange rate to see it in ${code || 'the bid\'s currency'}`;
  const segments = specsSegments(specs);
  const usedBy = (segment) =>
    new Set(
      specs.columns
        .filter((c) => c.segments.includes(segment))
        .map((c) => `${loiBandIndex(c.loi)}:${irBandIndex(c.ir)}`)
        .filter((k) => !k.includes('-1')),
    );
  const tables = segments.map((segment) => ({ segment, grid: card.rates[segment] || [], used: usedBy(segment) }));

  return (
    <Modal
      show={show}
      onClose={onClose}
      size="lg"
      title={`${card.name} · ${segmentLabel(segments)}`}
      footer={
        <div className="d-flex w-100 justify-content-between align-items-center flex-wrap">
          <small className="text-muted">{unit}.</small>
          <button type="button" className="btn btn-light" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <p className="text-muted small mb-2">
        <span className="badge badge-light border mr-2">Read-only</span>
        {card.description}. This rate card is assigned to the bid and cannot be changed.
        {segments.length > 1 ? ' A target group with several segments is priced at the highest of their rates.' : ''}
      </p>
      {tables.map(({ segment, grid, used }) => (
        <div className="mb-3" key={segment}>
          {tables.length > 1 ? <h6 className="dx-section-title mb-1">{segment}</h6> : null}
          <div className="table-responsive">
            <table className="table table-sm table-bordered dx-table dx-bid-rate-grid mb-0">
              <thead>
                <tr>
                  <th scope="col">LOI \ IR</th>
                  {IR_BAND_LABELS.map((l) => (
                    <th scope="col" key={l} className="text-right">
                      {l}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.map((row, r) => (
                  <tr key={LOI_BAND_LABELS[r]}>
                    <th scope="row">{LOI_BAND_LABELS[r]}</th>
                    {row.map((v, c) => (
                      <td key={IR_BAND_LABELS[c]} className={`text-right ${used.has(`${r}:${c}`) ? 'dx-bid-rate-used' : ''}`}>
                        {cpi(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {tables.some((t) => t.used.size) ? <small className="text-muted d-block">Highlighted cells are used by this bid&apos;s target groups.</small> : null}
    </Modal>
  );
}
