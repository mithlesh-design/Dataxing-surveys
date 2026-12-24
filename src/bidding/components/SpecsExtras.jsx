import { useEffect, useMemo, useState } from 'react';
import { Check } from '../../components/ui/FormBits';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { countryName } from '../../data/constants';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { COLUMN_ROLES, groupsFromTable, guessMapping, parseTableText, tablesInThread } from '../clientTable';
import { ORDER_TYPE_OTHERS, SPECIAL_REQUIREMENTS, STUDY_TYPES, STUDY_TYPE_FIRST, normalizeSpecial } from '../constants';
import { amountFrom, exchangeRate } from '../currency';
import { formatUsd } from '../format';
import { cpiReference, irBenchmarkFor } from '../insights';
import { scopeRows } from '../specs';

/**
 * Study Type (point 5): chosen before the specifications are worked on, and editable later. Saved as soon as it
 * changes (with a name for "Others"). It also becomes the order's methodology by default.
 */
export function StudyTypeCard({ bid, onChanged, disabled }) {
  const { toast, currentUser } = useApp();
  const [type, setType] = useState(bid.studyType || '');
  const [other, setOther] = useState(bid.studyTypeOther || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setType(bid.studyType || '');
    setOther(bid.studyTypeOther || '');
  }, [bid.studyType, bid.studyTypeOther]);

  const save = async (nextType, nextOther = other) => {
    if (!nextType || (nextType === ORDER_TYPE_OTHERS && !nextOther.trim())) return;
    setSaving(true);
    try {
      const saved = await biddingApi.setStudyType(bid.id, { studyType: nextType, studyTypeOther: nextOther }, currentUser.name);
      toast('success', `Study Type set to ${saved.studyTypeLabel}.`);
      onChanged(saved);
    } catch (err) {
      toast('error', `The Study Type was not saved: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const missing = !bid.studyType;
  return (
    <div className={`card dx-inner-card mb-3 ${missing ? 'dx-study-missing' : ''}`}>
      <div className="card-body py-3 d-flex flex-wrap align-items-end dx-study-card">
        <div>
          <label htmlFor="spec-study-type" className="dx-mini-label d-block mb-0">
            Study Type <span className="text-danger">*</span>
          </label>
          <select
            id="spec-study-type"
            className={`form-control form-control-sm dx-study-select ${missing ? 'is-invalid' : ''}`}
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              if (e.target.value !== ORDER_TYPE_OTHERS) save(e.target.value, '');
            }}
            disabled={disabled || saving}
          >
            <option value="">Select the study type…</option>
            {STUDY_TYPES.map((t) => (
              <option key={t.code} value={t.code}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
        {type === ORDER_TYPE_OTHERS ? (
          <div className="d-flex align-items-end">
            <div>
              <label htmlFor="spec-study-other" className="dx-mini-label d-block mb-0">
                Which study type?
              </label>
              <input
                id="spec-study-other"
                className="form-control form-control-sm"
                maxLength={80}
                placeholder="e.g. CATI + online"
                value={other}
                onChange={(e) => setOther(e.target.value)}
                disabled={disabled || saving}
              />
            </div>
            <button type="button" className="btn btn-outline-primary btn-sm ml-2" onClick={() => save(type, other)} disabled={disabled || saving || !other.trim()}>
              {saving ? <ButtonSpinner /> : null}
              Save
            </button>
          </div>
        ) : saving ? (
          <span className="spinner-border spinner-border-sm text-secondary mb-2" role="status" />
        ) : null}
        <small className={missing ? 'text-danger dx-study-help' : 'text-muted dx-study-help'}>
          {missing ? STUDY_TYPE_FIRST : 'Can be changed at any time; it becomes the order’s methodology when the order is raised.'}
        </small>
      </div>
    </div>
  );
}

/** Special requirements (FC / ET and others) and the targeting approach line of the quote. */
export function SpecialAndTargeting({ specs, onChange, disabled }) {
  const special = specs.special || [];
  return (
    <div className="d-flex flex-wrap align-items-start dx-bid-spec-controls dx-special-row">
      <div>
        <span className="dx-mini-label d-block">Special Requirements (SR)</span>
        <div className="dx-bid-checks" role="group" aria-label="Special Requirements">
          {SPECIAL_REQUIREMENTS.map((r) => (
            <Check
              key={r.value}
              id={`spec-sr-${r.value}`}
              label={r.label}
              checked={special.includes(r.value)}
              disabled={disabled}
              onChange={(on) => onChange({ special: normalizeSpecial(on ? [...special, r.value] : special.filter((v) => v !== r.value)) })}
            />
          ))}
          <input
            className="form-control form-control-sm dx-sr-other"
            placeholder="Other (optional)"
            aria-label="Other special requirement"
            maxLength={120}
            value={specs.specialOther || ''}
            onChange={(e) => onChange({ specialOther: e.target.value })}
            disabled={disabled}
          />
        </div>
      </div>
      <div className="dx-targeting-field">
        <label htmlFor="spec-targeting" className="dx-mini-label d-block mb-0">
          Targeting approach <span className="text-muted">(quote line, optional)</span>
        </label>
        <input
          id="spec-targeting"
          className="form-control form-control-sm"
          maxLength={200}
          placeholder="Defaults to the target group names"
          value={specs.targetingApproach || ''}
          onChange={(e) => onChange({ targetingApproach: e.target.value })}
          disabled={disabled}
        />
      </div>
    </div>
  );
}

/**
 * Client table import (no duplicate data entry): the client's own table, from an email on the thread or pasted,
 * mapped automatically to our specs (each column's role can be changed) and turned into target groups in the
 * standard matrix. The quote then goes out in our format. `onApply(columns, mode)` gets the new target groups.
 */
export function ClientTableModal({ bid, specs, onApply, onClose }) {
  const found = useMemo(() => tablesInThread(bid.thread), [bid.thread]);
  const [source, setSource] = useState(found.length ? '0' : 'paste');
  const [pasted, setPasted] = useState('');
  const rows = source === 'paste' ? parseTableText(pasted) : found[Number(source)]?.rows || [];
  const [mapping, setMapping] = useState(() => guessMapping(rows));
  const [mode, setMode] = useState('replace');
  const rate = exchangeRate(specs);

  useEffect(() => {
    setMapping(guessMapping(rows));
  }, [source, pasted]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = rows.length >= 2 ? groupsFromTable(rows, mapping, { segments: bid.segments, customRows: specs.rows, toUsd: (v) => Number(amountFrom(String(v), rate)) || v }) : null;
  const hasMarket = mapping.includes('market');

  return (
    <Modal
      show
      onClose={onClose}
      size="xl"
      title="Import the client's table"
      footer={
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!result?.columns.length} onClick={() => onApply(result.columns, mode)}>
            {mode === 'replace' ? 'Replace the target groups' : 'Add as new target groups'}
          </button>
        </>
      }
    >
      <p className="small text-muted">
        The client&rsquo;s table is read and mapped to our specs automatically: check the mapping of each column, then fill the matrix. Nothing is typed twice,
        and the quote still goes out in our standard format.
      </p>
      <div className="form-group">
        <label htmlFor="ct-source" className="dx-mini-label">
          Table
        </label>
        <select id="ct-source" className="form-control form-control-sm" value={source} onChange={(e) => setSource(e.target.value)}>
          {found.map((t, i) => (
            <option key={`${t.messageId}-${i}`} value={String(i)}>
              From {t.from}&rsquo;s email of {formatDateTime(t.at)} ({t.rows.length - 1} rows)
            </option>
          ))}
          <option value="paste">Paste a table (from Excel, Sheets or the email)</option>
        </select>
        {!found.length ? <small className="text-muted">No table was found in the client&rsquo;s emails on this thread.</small> : null}
      </div>
      {source === 'paste' ? (
        <div className="form-group">
          <label htmlFor="ct-paste" className="dx-mini-label">
            Paste the table (tab, | or comma separated, with its header row)
          </label>
          <textarea id="ct-paste" className="form-control form-control-sm text-monospace" rows={5} value={pasted} onChange={(e) => setPasted(e.target.value)} />
        </div>
      ) : null}
      {rows.length >= 2 ? (
        <>
          <h6 className="dx-section-title mb-2">Column mapping</h6>
          <div className="table-responsive dx-ct-table">
            <table className="table table-sm table-bordered mb-2">
              <thead>
                <tr>
                  {rows[0].map((h, i) => (
                    <th key={i} scope="col">
                      <div className="small text-muted text-truncate" title={h}>
                        {h || `Column ${i + 1}`}
                      </div>
                      <select
                        className="form-control form-control-sm"
                        value={mapping[i] || ''}
                        onChange={(e) => setMapping(mapping.map((m, j) => (j === i ? e.target.value : m === e.target.value && e.target.value ? '' : m)))}
                        aria-label={`Maps ${h || `column ${i + 1}`} to`}
                      >
                        {COLUMN_ROLES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(1, 9).map((r, i) => (
                  <tr key={i}>
                    {rows[0].map((_, j) => (
                      <td key={j} className="small">
                        {r[j]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!hasMarket ? <div className="alert alert-warning small py-2">Map a column to Market / country: each row becomes a market of a target group.</div> : null}
          {result ? (
            <div className="small mb-2">
              <strong>
                {result.columns.length} target group{result.columns.length === 1 ? '' : 's'}
              </strong>{' '}
              ({result.columns.map((c) => `${c.label}: ${c.markets.map((m) => m.code).join(', ')}`).join('; ') || 'none'})
              {result.skipped ? <span className="text-warning"> · {result.skipped} row(s) skipped: no known market</span> : null}. CPIs in the table are taken as
              manual CPIs in the bid&rsquo;s currency; empty ones are suggested from the rate card.
            </div>
          ) : null}
          <div className="dx-radio-group" role="radiogroup" aria-label="How to import">
            <div className="dx-radio">
              <input id="ct-replace" type="radio" name="ct-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
              <label htmlFor="ct-replace">Replace the current target groups</label>
            </div>
            <div className="dx-radio">
              <input id="ct-add" type="radio" name="ct-mode" checked={mode === 'add'} onChange={() => setMode('add')} />
              <label htmlFor="ct-add">Add them after the current ones</label>
            </div>
          </div>
        </>
      ) : source === 'paste' && pasted.trim() ? (
        <p className="small text-danger">The pasted text needs a header row and at least one data row.</p>
      ) : null}
    </Modal>
  );
}

/**
 * Historical CPI reference and IR benchmark (points 12–13) for each market of the target groups being priced:
 * what was quoted (and ordered) before for the same market and audience with a similar LOI / IR, in USD.
 */
export function CpiReferencePanel({ bid, specs }) {
  const [lines, setLines] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open || lines) return undefined;
    let live = true;
    biddingApi
      .quoteHistory()
      .then((l) => live && setLines(l))
      .catch((err) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [open, lines]);

  const groups = scopeRows(specs);
  const rows = lines
    ? groups.flatMap((g) =>
        g.markets.map((m) => {
          const query = { country: m.code, segments: g.segments, loi: g.loi, ir: g.ir, studyType: bid.studyType };
          return { g, m, ref: cpiReference(lines, query, { excludeBidId: bid.id, limit: 3 }), ir: irBenchmarkFor(lines, query, bid.id) };
        }),
      )
    : [];

  return (
    <div className="card dx-inner-card mb-3">
      <div className="card-body py-3">
        <button type="button" className="btn btn-link p-0 dx-section-title mb-0 dx-ref-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {open ? '▾' : '▸'} Historical CPI &amp; IR reference
          <small className="text-muted font-weight-normal ml-2">earlier quotes for the same markets and audiences</small>
        </button>
        {open ? (
          error ? (
            <div className="alert alert-danger small mt-2 mb-0">{error}</div>
          ) : !lines ? (
            <Spinner className="py-3" label="Loading the history" />
          ) : !rows.length ? (
            <p className="small text-muted mt-2 mb-0">Add markets to the target groups to see references.</p>
          ) : (
            <div className="table-responsive mt-2">
              <table className="table table-sm dx-ref-table mb-1">
                <thead>
                  <tr>
                    <th scope="col">Target group · market</th>
                    <th scope="col">This bid (USD)</th>
                    <th scope="col">Quoted before (median · range)</th>
                    <th scope="col">Ordered at</th>
                    <th scope="col">IR benchmark</th>
                    <th scope="col">Closest quotes</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ g, m, ref, ir }) => {
                    const off = ref?.quoted && Number.isFinite(m.cpi) ? (m.cpi - ref.quoted.median) / ref.quoted.median : null;
                    return (
                      <tr key={`${g.id}-${m.code}`}>
                        <td>
                          <strong>{g.label || 'Target group'}</strong> · {countryName(m.code)}
                          <div className="small text-muted">
                            LOI {Number.isFinite(g.loi) ? g.loi : '—'} · IR {Number.isFinite(g.ir) ? `${g.ir}%` : '—'}
                          </div>
                        </td>
                        <td>
                          {Number.isFinite(m.cpi) ? formatUsd(m.cpi) : '—'}
                          {off !== null && Math.abs(off) >= 0.15 ? (
                            <div className={`small ${off > 0 ? 'text-danger' : 'text-success'}`}>
                              {off > 0 ? '+' : ''}
                              {Math.round(off * 100)}% vs median
                            </div>
                          ) : null}
                        </td>
                        <td>
                          {ref?.quoted ? (
                            <>
                              {formatUsd(ref.quoted.median)}
                              <div className="small text-muted">
                                {formatUsd(ref.quoted.min)}–{formatUsd(ref.quoted.max)} · {ref.quoted.count} quote{ref.quoted.count === 1 ? '' : 's'}
                              </div>
                            </>
                          ) : (
                            <span className="text-muted small">No similar quote yet</span>
                          )}
                        </td>
                        <td>{ref?.ordered ? formatUsd(ref.ordered.median) : <span className="text-muted small">—</span>}</td>
                        <td>
                          {ir ? (
                            <>
                              {Math.round(ir.median)}% <span className="small text-muted">median</span>
                              <div className="small text-muted">
                                {Math.round(ir.min)}–{Math.round(ir.max)}% · {ir.bids} bid{ir.bids === 1 ? '' : 's'}
                                {ir.byStudyType ? ' · same study type' : ''}
                              </div>
                              {Number.isFinite(g.ir) && g.ir > ir.max * 1.25 ? <div className="small text-danger">IR looks optimistic</div> : null}
                            </>
                          ) : (
                            <span className="text-muted small">—</span>
                          )}
                        </td>
                        <td className="small">
                          {ref?.quotes.length
                            ? ref.quotes.map((q) => (
                                <div key={`${q.bidId}-${q.country}-${q.group}`}>
                                  {q.code} · {q.client} · {formatUsd(q.cpiUsd)} (LOI {q.loi}, IR {q.ir}%)
                                </div>
                              ))
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <small className="text-muted">Similar = same market, an overlapping segment and a close LOI / IR (the same study type counts first). All amounts in USD.</small>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}
