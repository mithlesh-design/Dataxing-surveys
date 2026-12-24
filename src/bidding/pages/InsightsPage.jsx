import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PageTitle from '../../components/ui/PageTitle';
import { ButtonTabs } from '../../components/ui/Tabs';
import { ErrorState, Spinner } from '../../components/ui/States';
import { countryName } from '../../data/constants';
import { formatDate } from '../../utils/format';
import { biddingApi, subscribeToData } from '../api/biddingApi';
import BiddingNav from '../components/BiddingNav';
import { SEGMENTS, STUDY_TYPES, studyTypeLabel } from '../constants';
import { formatUsd } from '../format';
import { irBenchmarks, stats } from '../insights';
import { bidPath } from '../paths';

const VIEWS = [
  { value: 'cpi', label: 'Historical CPI' },
  { value: 'ir', label: 'IR benchmarks' },
];

const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '—');
const mins = (v) => (Number.isFinite(v) ? `${Math.round(v)} min` : '—');
const usd = (v) => (Number.isFinite(v) ? formatUsd(v) : '—');

/**
 * CPI & IR Insights (points 12 and 13): every CPI quoted before, by market, audience and methodology, with the CPI
 * each order was raised at, and the IR benchmarks for a market × audience × methodology. Amounts are in USD.
 */
export default function InsightsPage() {
  const [state, setState] = useState({ loading: true, error: '', lines: [] });
  const [view, setView] = useState('cpi');
  const [filters, setFilters] = useState({ country: '', segment: '', studyType: '', loi: '', ir: '' });

  const load = useCallback(async (silent = false) => {
    if (!silent) setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      setState({ loading: false, error: '', lines: await biddingApi.quoteHistory() });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => subscribeToData(() => load(true)), [load]);

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const countries = useMemo(() => [...new Set(state.lines.map((l) => l.country))].sort((a, b) => countryName(a).localeCompare(countryName(b))), [state.lines]);

  // CPI lines matching the filters; LOI / IR match within ±25% (at least ±2).
  const near = (value, target) => {
    if (target === '') return true;
    const t = Number(target);
    return Number.isFinite(value) && Math.abs(value - t) <= Math.max(2, t * 0.25);
  };
  const cpiLines = state.lines
    .filter((l) => !filters.country || l.country === filters.country)
    .filter((l) => !filters.segment || l.segments.includes(filters.segment))
    .filter((l) => !filters.studyType || l.studyType === filters.studyType)
    .filter((l) => near(l.loi, filters.loi) && near(l.ir, filters.ir))
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const quoted = stats(cpiLines.map((l) => l.cpiUsd));
  const ordered = stats(cpiLines.map((l) => l.finalCpiUsd));
  const benchmarks = irBenchmarks(state.lines, filters);

  return (
    <>
      <PageTitle title="Bidding" />
      <BiddingNav />
      <div className="card dx-inner-card mb-3">
        <div className="card-body py-3">
          <h6 className="dx-section-title mb-1">CPI &amp; IR Insights</h6>
          <small className="text-muted d-block mb-3">
            Built from every quote submitted so far. Use it to price a new bid: the CPI quoted and won before for the same market, audience and methodology,
            and the IR those studies were quoted at. Amounts are in USD.
          </small>
          <div className="form-row dx-insight-filters">
            <div className="col-sm-6 col-lg-3 mb-2">
              <label htmlFor="in-country" className="dx-mini-label">
                Market
              </label>
              <select id="in-country" className="form-control form-control-sm" value={filters.country} onChange={set('country')}>
                <option value="">All markets</option>
                {countries.map((c) => (
                  <option key={c} value={c}>
                    {countryName(c)} ({c})
                  </option>
                ))}
              </select>
            </div>
            <div className="col-sm-6 col-lg-2 mb-2">
              <label htmlFor="in-segment" className="dx-mini-label">
                Audience
              </label>
              <select id="in-segment" className="form-control form-control-sm" value={filters.segment} onChange={set('segment')}>
                <option value="">All audiences</option>
                {SEGMENTS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="col-sm-6 col-lg-3 mb-2">
              <label htmlFor="in-study" className="dx-mini-label">
                Methodology (Study Type)
              </label>
              <select id="in-study" className="form-control form-control-sm" value={filters.studyType} onChange={set('studyType')}>
                <option value="">All methodologies</option>
                {STUDY_TYPES.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            {view === 'cpi' ? (
              <>
                <div className="col-6 col-lg-2 mb-2">
                  <label htmlFor="in-loi" className="dx-mini-label">
                    LOI (min) near
                  </label>
                  <input id="in-loi" type="number" min="1" className="form-control form-control-sm" value={filters.loi} onChange={set('loi')} placeholder="Any" />
                </div>
                <div className="col-6 col-lg-2 mb-2">
                  <label htmlFor="in-ir" className="dx-mini-label">
                    IR (%) near
                  </label>
                  <input id="in-ir" type="number" min="1" max="100" className="form-control form-control-sm" value={filters.ir} onChange={set('ir')} placeholder="Any" />
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <ButtonTabs items={VIEWS} value={view} onChange={setView} label="Insight" />

      {state.error ? (
        <ErrorState message={state.error} onRetry={() => load()} />
      ) : state.loading ? (
        <Spinner className="py-5" label="Loading the quote history" />
      ) : view === 'cpi' ? (
        <>
          <div className="dx-insight-tiles">
            <Tile label="Quotes found" value={cpiLines.length} />
            <Tile label="Median CPI quoted" value={usd(quoted?.median)} note={quoted ? `${usd(quoted.min)} – ${usd(quoted.max)}` : null} />
            <Tile label="Average CPI quoted" value={usd(quoted?.avg)} />
            <Tile label="Median CPI ordered at" value={usd(ordered?.median)} note={ordered ? `${ordered.count} ordered market${ordered.count === 1 ? '' : 's'}` : 'None ordered'} />
          </div>
          <div className="card dx-inner-card">
            <div className="card-body p-0">
              {!cpiLines.length ? (
                <p className="text-muted text-center py-5 mb-0">No earlier quote matches these filters.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table table-sm table-bordered dx-table mb-0 dx-ref-table">
                    <thead>
                      <tr>
                        <th scope="col">Bid</th>
                        <th scope="col">Date</th>
                        <th scope="col">Client</th>
                        <th scope="col">Market</th>
                        <th scope="col">Audience</th>
                        <th scope="col">Methodology</th>
                        <th scope="col" className="text-right">
                          LOI
                        </th>
                        <th scope="col" className="text-right">
                          IR
                        </th>
                        <th scope="col" className="text-right">
                          N
                        </th>
                        <th scope="col" className="text-right">
                          CPI quoted
                        </th>
                        <th scope="col" className="text-right">
                          CPI ordered
                        </th>
                        <th scope="col">Outcome</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cpiLines.slice(0, 200).map((l, i) => (
                        <tr key={`${l.bidId}-${l.group}-${l.country}-${i}`}>
                          <td>
                            <Link to={bidPath(l.bidId, 'specs')}>{l.code}</Link>
                          </td>
                          <td className="text-nowrap">{formatDate(l.at)}</td>
                          <td>{l.client}</td>
                          <td title={countryName(l.country)}>{l.country}</td>
                          <td>
                            {l.segments.join(' + ')}
                            {l.group ? <div className="dx-bid-subnote">{l.group}</div> : null}
                          </td>
                          <td>{studyTypeLabel(l.studyType) || '—'}</td>
                          <td className="text-right">{mins(l.loi)}</td>
                          <td className="text-right">{pct(l.ir)}</td>
                          <td className="text-right">{Number.isFinite(l.n) ? l.n.toLocaleString('en-US') : '—'}</td>
                          <td className="text-right">{usd(l.cpiUsd)}</td>
                          <td className="text-right">{usd(l.finalCpiUsd)}</td>
                          <td>
                            {l.status}
                            {l.reason ? <div className="dx-bid-subnote">{l.reason}</div> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {cpiLines.length > 200 ? <p className="small text-muted px-3 py-2 mb-0">The latest 200 quotes are shown. Narrow the filters to see others.</p> : null}
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="card dx-inner-card">
          <div className="card-body p-0">
            {!benchmarks.length ? (
              <p className="text-muted text-center py-5 mb-0">No IR on record for these filters.</p>
            ) : (
              <div className="table-responsive">
                <table className="table table-sm table-bordered dx-table mb-0 dx-ref-table">
                  <thead>
                    <tr>
                      <th scope="col">Market</th>
                      <th scope="col">Audience</th>
                      <th scope="col">Methodology</th>
                      <th scope="col" className="text-right">
                        Bids
                      </th>
                      <th scope="col" className="text-right">
                        Median IR quoted
                      </th>
                      <th scope="col">IR range</th>
                      <th scope="col" className="text-right">
                        Median IR ordered
                      </th>
                      <th scope="col" className="text-right">
                        Median LOI
                      </th>
                      <th scope="col">Last quoted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarks.map((b) => (
                      <tr key={b.key}>
                        <td>
                          {countryName(b.country)} <span className="text-muted">({b.country})</span>
                        </td>
                        <td>{b.segment}</td>
                        <td>{studyTypeLabel(b.studyType) || 'Not set'}</td>
                        <td className="text-right">{b.bids}</td>
                        <td className="text-right font-weight-bold">{pct(b.quoted?.median)}</td>
                        <td>
                          <IrRange s={b.quoted} />
                        </td>
                        <td className="text-right">{pct(b.ordered?.median)}</td>
                        <td className="text-right">{mins(b.loi?.median)}</td>
                        <td className="text-nowrap">{formatDate(b.lastAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Tile({ label, value, note }) {
  return (
    <div className="dx-insight-tile">
      <div className="dx-insight-tile-label">{label}</div>
      <div className="dx-insight-tile-value">{value}</div>
      {note ? <div className="dx-insight-tile-note">{note}</div> : null}
    </div>
  );
}

// The IR range as a bar on a 0–100% track, with the median marked.
function IrRange({ s }) {
  if (!s) return '—';
  return (
    <div className="dx-ir-range" title={`${pct(s.min)} to ${pct(s.max)}, median ${pct(s.median)}`}>
      <div className="dx-ir-track">
        <span className="dx-ir-span" style={{ left: `${s.min}%`, width: `${Math.max(1, s.max - s.min)}%` }} />
        <span className="dx-ir-median" style={{ left: `${s.median}%` }} />
      </div>
      <span className="dx-ir-label">
        {pct(s.min)} – {pct(s.max)}
      </span>
    </div>
  );
}
