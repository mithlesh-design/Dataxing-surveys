import { useEffect, useState } from 'react';
import Modal from '../../components/ui/Modal';
import { SEGMENTS } from '../constants';
import { formatUsd } from '../format';
import { IR_BAND_LABELS, LOI_BAND_LABELS, RATE_CARDS, irBandIndex, loiBandIndex, rateCardById } from '../rateCards';

// Read-only view of a rate card's CPI grid. Cells used by the current target groups are highlighted.
export default function RateCardModal({ show, onClose, specs, onApply }) {
  const [cardId, setCardId] = useState(specs.rateCardId);
  const [segment, setSegment] = useState(specs.segment);

  useEffect(() => {
    if (show) {
      setCardId(specs.rateCardId);
      setSegment(specs.segment);
    }
  }, [show, specs.rateCardId, specs.segment]);

  const card = rateCardById(cardId);
  const grid = card.rates[segment] || [];
  const used = new Set(
    segment === specs.segment
      ? specs.columns.map((c) => `${loiBandIndex(c.loi)}:${irBandIndex(c.ir)}`).filter((k) => !k.includes('-1'))
      : [],
  );

  return (
    <Modal
      show={show}
      onClose={onClose}
      size="lg"
      title="Rate card"
      footer={
        <div className="d-flex w-100 justify-content-between align-items-center flex-wrap">
          <small className="text-muted">CPI in USD by LOI (rows) and incidence rate (columns).</small>
          <div>
            <button type="button" className="btn btn-light mr-2" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={cardId === specs.rateCardId}
              onClick={() => {
                onApply(cardId);
                onClose();
              }}
            >
              Use {card.name}
            </button>
          </div>
        </div>
      }
    >
      <div className="d-flex flex-wrap align-items-end mb-3 dx-bid-spec-controls">
        <div>
          <label htmlFor="rcm-card" className="dx-mini-label d-block">
            Rate card
          </label>
          <select id="rcm-card" className="form-control form-control-sm" value={cardId} onChange={(e) => setCardId(e.target.value)}>
            {RATE_CARDS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className="dx-mini-label d-block">Segment</span>
          <div className="btn-group btn-group-sm" role="group" aria-label="Segment">
            {SEGMENTS.map((s) => (
              <button
                key={s}
                type="button"
                className={`btn ${segment === s ? 'btn-dark' : 'btn-outline-dark'}`}
                aria-pressed={segment === s}
                onClick={() => setSegment(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="text-muted small mb-2">{card.description}</p>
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
