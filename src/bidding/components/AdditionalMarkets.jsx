import { useState } from 'react';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { COUNTRIES, countryName } from '../../data/constants';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { formatMoney } from '../format';
import { MARKET_SOURCE, originalCodes } from '../orders';

const BLANK = { code: '', audience: '', n: '', cpi: '' };
const ALL_AUDIENCES = 'All audiences';

/**
 * Countries added to the study after the order was raised. They are recorded on the order under its DXQ- / DXD- ID,
 * apart from the original specs, whichever way they came in: added here, or as a market in the project setup.
 * Read-only unless `editable`.
 */
export default function AdditionalMarkets({ order, editable = false, onChanged }) {
  const { toast, confirm, currentUser } = useApp();
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const markets = order.additionalMarkets || [];
  const taken = new Set([...originalCodes(order), ...markets.filter((m) => m.id !== draft?.id).map((m) => m.code)]);
  const options = COUNTRIES.filter((c) => !taken.has(c.code));
  const audiences = (order.scope || []).map((g) => g.label).filter(Boolean);

  const open = (values) => {
    setErrors({});
    setDraft(values);
  };
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
  };

  const save = async () => {
    setSaving(true);
    try {
      const saved = await biddingApi.saveAdditionalMarket(order.id, draft, currentUser.name);
      toast('success', `${countryName(draft.code)} ${draft.id ? 'updated on' : 'added to'} ${order.projectId}.`);
      setDraft(null);
      onChanged(saved);
    } catch (err) {
      if (err.field) setErrors({ [err.field]: err.message });
      else toast('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (m) => {
    const ok = await confirm({
      title: 'Remove country?',
      message: (
        <>
          Remove <strong>{countryName(m.code)}</strong> from the additional countries of {order.projectId}?
        </>
      ),
      confirmText: 'Remove',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      const saved = await biddingApi.removeAdditionalMarket(order.id, m.id, currentUser.name);
      toast('success', `${countryName(m.code)} removed from ${order.projectId}.`);
      onChanged(saved);
    } catch (err) {
      toast('error', err.message);
    }
  };

  const invalid = (key) => (errors[key] ? 'is-invalid' : '');
  const fieldError = (key) => (errors[key] ? <div className="invalid-feedback d-block">{errors[key]}</div> : null);
  // Enter saves the row instead of submitting a form around it.
  const onKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    save();
  };

  const editRow = draft ? (
    <tr key={draft.id || 'new'}>
      <td>
        <select className={`form-control form-control-sm ${invalid('code')}`} value={draft.code} onChange={(e) => set({ code: e.target.value })} aria-label="Country" autoFocus>
          <option value="">--Choose--</option>
          {options.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} ({c.code})
            </option>
          ))}
        </select>
        {fieldError('code')}
      </td>
      <td>
        <select className="form-control form-control-sm" value={draft.audience} onChange={(e) => set({ audience: e.target.value })} aria-label="Audience">
          <option value="">{ALL_AUDIENCES}</option>
          {audiences.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </td>
      <td>
        <input
          type="number"
          min={1}
          step={1}
          className={`form-control form-control-sm ${invalid('n')}`}
          value={draft.n}
          onChange={(e) => set({ n: e.target.value })}
          onKeyDown={onKeyDown}
          aria-label="N"
        />
        {fieldError('n')}
      </td>
      <td>
        <input
          type="number"
          min={0}
          step="0.01"
          className={`form-control form-control-sm ${invalid('cpi')}`}
          value={draft.cpi}
          onChange={(e) => set({ cpi: e.target.value })}
          onKeyDown={onKeyDown}
          aria-label={`CPI (${order.currency})`}
        />
        {fieldError('cpi')}
      </td>
      <td colSpan={2} className="text-nowrap">
        <button type="button" className="btn btn-primary btn-sm mr-1" onClick={save} disabled={saving}>
          {saving ? <ButtonSpinner /> : null}
          {draft.id ? 'Save' : 'Add'}
        </button>
        <button type="button" className="btn btn-light btn-sm" onClick={() => setDraft(null)} disabled={saving}>
          Cancel
        </button>
      </td>
    </tr>
  ) : null;

  return (
    <div className="dx-bid-additional">
      <div className="d-flex justify-content-between align-items-center flex-wrap mb-2">
        <span>
          <strong>
            {order.bidCode} / {order.projectId}
          </strong>{' '}
          <span className="text-muted small">Original countries: {originalCodes(order).join(', ')}</span>
        </span>
        {editable && !draft ? (
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => open(BLANK)}>
            + Add country
          </button>
        ) : null}
      </div>
      {markets.length || draft ? (
        <div className="table-responsive">
          <table className="table table-sm table-bordered dx-table mb-0">
            <thead>
              <tr>
                <th scope="col">Country</th>
                <th scope="col">Audience</th>
                <th scope="col">N</th>
                <th scope="col">CPI ({order.currency})</th>
                <th scope="col">Added</th>
                <th scope="col">Project</th>
              </tr>
            </thead>
            <tbody>
              {markets.map((m) =>
                draft?.id === m.id ? (
                  editRow
                ) : (
                  <tr key={m.id}>
                    <td>
                      <strong>{m.code}</strong> {countryName(m.code)}
                    </td>
                    <td>{m.audience || ALL_AUDIENCES}</td>
                    <td>{Number.isFinite(m.n) ? m.n.toLocaleString('en-US') : '—'}</td>
                    <td>{Number.isFinite(m.cpi) ? formatMoney(m.cpi, order.currency) : '—'}</td>
                    <td>
                      {formatDateTime(m.addedAt)}
                      <div className="dx-bid-subnote">
                        {m.source === MARKET_SOURCE.PROJECT ? 'In project setup, by' : 'By'} {m.addedBy}
                      </div>
                    </td>
                    <td>
                      {m.inProject ? <span className="badge badge-success">In project</span> : <span className="text-muted small">Not in project yet</span>}
                      {editable && !draft ? (
                        <div className="text-nowrap">
                          <button
                            type="button"
                            className="btn btn-link btn-sm p-0 mr-2"
                            onClick={() => open({ id: m.id, code: m.code, audience: m.audience, n: String(m.n ?? ''), cpi: String(m.cpi ?? '') })}
                          >
                            Edit
                          </button>
                          {m.inProject ? null : (
                            <button type="button" className="btn btn-link btn-sm p-0 text-danger" onClick={() => remove(m)}>
                              Remove
                            </button>
                          )}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ),
              )}
              {draft && !draft.id ? editRow : null}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted small mb-0">No countries were added after the order.</p>
      )}
    </div>
  );
}
