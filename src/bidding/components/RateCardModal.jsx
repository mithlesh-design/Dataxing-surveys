import Modal from '../../components/ui/Modal';
import { formatUsd } from '../format';
import { IR_BAND_LABELS, LOI_BAND_LABELS, irBandIndex, loiBandIndex, rateCardById } from '../rateCards';

/**
 * Read-only view of the rate card assigned to the bid, for the bid's current segment.
 * Users cannot pick another card here or anywhere else; cells used by the target groups are highlighted.
 */
export default function RateCardModal({ show, onClose, specs }) {
  const card = rateCardById(specs.rateCardId);
  const grid = card.rates[specs.segment] || [];
  const used = new Set(specs.columns.map((c) => `${loiBandIndex(c.loi)}:${irBandIndex(c.ir)}`).filter((k) => !k.includes('-1')));

  return (
    <Modal
      show={show}
      onClose={onClose}
      size="lg"
      title={`${card.name} · ${specs.segment}`}
      footer={
        <div className="d-flex w-100 justify-content-between align-items-center flex-wrap">
          <small className="text-muted">CPI in USD by LOI (rows) and incidence rate (columns).</small>
          <button type="button" className="btn btn-light" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <p className="text-muted small mb-2">
        <span className="badge badge-light border mr-2">Read-only</span>
        {card.description}. This rate card is assigned to the bid and cannot be changed.
      </p>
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
                    {formatUsd(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {used.size ? <small className="text-muted d-block mt-2">Highlighted cells are used by this bid&apos;s target groups.</small> : null}
    </Modal>
  );
}
