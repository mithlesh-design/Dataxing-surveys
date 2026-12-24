import { useCallback, useEffect, useMemo, useState } from 'react';
import Icon from '../../components/Icons';
import PageTitle from '../../components/ui/PageTitle';
import { ButtonSpinner, ErrorState, Spinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { PM_NAMES } from '../../data/constants';
import { ROLES, isManager } from '../../data/users';
import { downloadCsv } from '../../utils/csv';
import { formatDate, formatDateTime, toYmd } from '../../utils/format';
import { biddingApi, subscribeToData } from '../api/biddingApi';
import BiddingNav from '../components/BiddingNav';
import { studyTypeLabel } from '../constants';
import { formatDuration, formatUsd } from '../format';
import {
  PERIODS,
  clientBusiness,
  conversion,
  cpiGmBy,
  inPeriod,
  lostReasons,
  pmPerformance,
  salesPerformance,
  turnaround,
  workload,
} from '../reports';

const pct = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '—');
const gmPct = (v) => (Number.isFinite(v) ? `${v.toFixed(1)}%` : '—');
const usd = (v) => (Number.isFinite(v) ? formatUsd(v) : '—');
const dur = (ms) => (Number.isFinite(ms) ? formatDuration(ms) : '—');
const count = (v) => (Number.isFinite(v) ? v.toLocaleString('en-US') : '—');
// Compact USD for stat tiles: $1,284 / $12.9K / $4.2M.
const usdCompact = (v) => {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (Math.abs(v) >= 1e4) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${Math.round(v).toLocaleString('en-US')}`;
};

/**
 * Management reports: bid conversion, sales and PM performance, CPI / GM, lost-opportunity reasons, pending workload,
 * turnaround and client-wise business, for a period and for the team or one person (individual report).
 * Managers / TLs see everyone; a Sales user or a PM sees their own report.
 */
export default function ReportsPage() {
  const { currentUser, toast } = useApp();
  const manager = isManager(currentUser);
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const [period, setPeriod] = useState('90');
  const [person, setPerson] = useState(manager ? '' : currentUser.name);
  const [allocating, setAllocating] = useState(false);
  const [allClients, setAllClients] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      setState({ loading: false, error: '', data: await biddingApi.reportData() });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => subscribeToData(() => load(true)), [load]);
  // A non-manager always sees their own report (the profile menu can switch users).
  useEffect(() => {
    setPerson(manager ? '' : currentUser.name);
  }, [manager, currentUser.name]);

  const owners = state.data?.owners || [];
  const kind = !person ? 'team' : PM_NAMES.includes(person) || currentUser.role === ROLES.PM ? 'pm' : 'sales';

  const view = useMemo(() => {
    if (!state.data) return null;
    const allBids = state.data.bids;
    const allOrders = state.data.orders;
    let bids = allBids;
    let orders = allOrders;
    if (kind === 'sales') {
      bids = allBids.filter((b) => b.owner === person);
      orders = allOrders.filter((o) => o.owner === person);
    } else if (kind === 'pm') {
      orders = allOrders.filter((o) => o.pmName === person);
      const ids = new Set(orders.map((o) => o.bidId));
      bids = allBids.filter((b) => ids.has(b.id));
    }
    const pBids = inPeriod(bids, period);
    const pOrders = inPeriod(orders, period);
    const people = kind === 'sales' ? [person] : owners;
    return {
      bids: pBids,
      orders: pOrders,
      conv: conversion(pBids),
      sales: salesPerformance(pBids, pOrders, people),
      pms: pmPerformance(pOrders),
      byStudy: cpiGmBy(pOrders, 'studyType', (v) => studyTypeLabel(v)),
      reasons: lostReasons(pBids),
      tat: turnaround(pBids),
      // Workload is what is open now, whatever the period.
      load: workload(bids, orders, people),
      clients: clientBusiness(pBids, pOrders),
      revenue: pOrders.reduce((s, o) => s + (o.totalUsd || 0), 0),
      gm: pOrders.filter((o) => Number.isFinite(o.gm)),
    };
  }, [state.data, kind, person, period, owners]);

  const autoAssign = async () => {
    setAllocating(true);
    try {
      const { assignments } = await biddingApi.autoAssign(currentUser.name);
      toast(assignments.length ? 'success' : 'info', assignments.length ? `${assignments.length} bid${assignments.length === 1 ? '' : 's'} allocated automatically.` : 'Every open bid is already assigned.');
      load(true);
    } catch (err) {
      toast('error', `Allocation failed: ${err.message}`);
    } finally {
      setAllocating(false);
    }
  };

  const exportReport = () => {
    if (!view?.bids.length && !view?.orders.length) {
      toast('warning', 'There is nothing to export for this selection.');
      return;
    }
    const orderOf = (bidId) => view.orders.filter((o) => o.bidId === bidId);
    const columns = [
      { label: 'Bid ID', value: (b) => b.code },
      { label: 'Client', value: (b) => b.client },
      { label: 'Assigned To', value: (b) => b.owner || '' },
      { label: 'Status', value: (b) => b.status },
      { label: 'Reason', value: (b) => b.reason || '' },
      { label: 'Study Type', value: (b) => studyTypeLabel(b.studyType) },
      { label: 'Received', value: (b) => formatDateTime(b.receivedAt) },
      { label: 'Quoted', value: (b) => (b.submittedAt ? formatDateTime(b.submittedAt) : '') },
      { label: 'Quote Turnaround (hours)', value: (b) => (b.submittedAt ? ((new Date(b.submittedAt) - new Date(b.receivedAt)) / 3600000).toFixed(1) : '') },
      { label: 'Bid Value (USD)', value: (b) => b.valueUsd.toFixed(2) },
      { label: 'Follow-ups', value: (b) => b.followUps },
      { label: 'Orders', value: (b) => orderOf(b.id).map((o) => o.projectId).join(' ') },
      { label: 'Order Value (USD)', value: (b) => orderOf(b.id).reduce((s, o) => s + o.totalUsd, 0).toFixed(2) },
      { label: 'Expected GM (%)', value: (b) => orderOf(b.id).map((o) => o.gm ?? '').join(' ') },
      { label: 'PM', value: (b) => orderOf(b.id).map((o) => o.pmName || '').join(' ') },
    ];
    const who = person ? person.toLowerCase().replace(/[^a-z]+/g, '-') : 'team';
    downloadCsv(`bidding-report-${who}-${toYmd(new Date())}.csv`, columns, view.bids);
    toast('success', `Exported ${view.bids.length} bid${view.bids.length === 1 ? '' : 's'}.`);
  };

  const periodLabel = PERIODS.find((p) => p.value === period)?.label;
  const title = person ? `Individual report: ${person}` : 'Team report';

  return (
    <>
      <PageTitle title="Bidding" />
      <BiddingNav />
      <div className="card dx-inner-card mb-3">
        <div className="card-body py-3">
          <div className="d-flex flex-wrap align-items-end dx-report-filters">
            <div className="mr-auto mb-2">
              <h6 className="dx-section-title mb-1">{title}</h6>
              <small className="text-muted">
                {periodLabel}, by the date each bid or order came in. Amounts are in USD.
                {state.data ? ` Updated ${formatDateTime(state.data.generatedAt)}.` : ''}
              </small>
            </div>
            <div className="mb-2 mr-2">
              <label htmlFor="rp-period" className="dx-mini-label d-block mb-0">
                Period
              </label>
              <select id="rp-period" className="form-control form-control-sm" value={period} onChange={(e) => setPeriod(e.target.value)}>
                {PERIODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="mb-2 mr-2">
              <label htmlFor="rp-person" className="dx-mini-label d-block mb-0">
                Report for
              </label>
              <select
                id="rp-person"
                className="form-control form-control-sm"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                disabled={!manager}
                title={manager ? undefined : 'You see your own report. A Manager / TL sees the whole team.'}
              >
                {manager ? <option value="">Whole team</option> : null}
                <optgroup label="Sales">
                  {owners.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </optgroup>
                <optgroup label="PM team">
                  {PM_NAMES.map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </optgroup>
                {!manager && !owners.includes(currentUser.name) && !PM_NAMES.includes(currentUser.name) ? <option>{currentUser.name}</option> : null}
              </select>
            </div>
            <button type="button" className="btn btn-outline-primary btn-sm mb-2" onClick={exportReport} disabled={!view}>
              <Icon name="download" size={16} className="mr-1" />
              Export CSV
            </button>
          </div>
        </div>
      </div>

      {state.error ? (
        <ErrorState message={state.error} onRetry={() => load()} />
      ) : !view ? (
        <Spinner className="py-5" label="Building the reports" />
      ) : (
        <>
          <div className="dx-insight-tiles">
            <Tile label="Bids received" value={count(view.conv.received)} note={`${view.conv.inProgress} in progress`} />
            <Tile label="Quote rate" value={pct(view.conv.quoteRate)} note={`${view.conv.quoted} quoted`} />
            <Tile label="Win rate" value={pct(view.conv.winRate)} note={`${view.conv.won} of ${view.conv.quoted} quotes ordered`} />
            <Tile label="Revenue won" value={usdCompact(view.revenue)} note={`${view.orders.length} order${view.orders.length === 1 ? '' : 's'}`} />
            <Tile
              label="Average GM"
              value={view.gm.length ? gmPct(view.gm.reduce((s, o) => s + o.gm, 0) / view.gm.length) : '—'}
              note={view.gm.length ? `${view.gm.length} order${view.gm.length === 1 ? '' : 's'} with a GM` : 'No GM recorded'}
            />
            <Tile label="Median quote turnaround" value={dur(view.tat.quote?.median)} note="Bid received to quote sent" />
          </div>

          <div className="row">
            <div className="col-lg-6 mb-3">
              <Section className="h-100 mb-0" title="Bid conversion" note="Bids received, quoted and won (ordered) in the period.">
                <BarList
                  label="Bid conversion"
                  rows={[
                    { key: 'r', label: 'Received', value: view.conv.received },
                    { key: 'q', label: 'Quoted', value: view.conv.quoted, title: `Quoted: ${view.conv.quoted} (${pct(view.conv.quoteRate)} of received)` },
                    { key: 'w', label: 'Won', value: view.conv.won, title: `Won: ${view.conv.won} (${pct(view.conv.winRate)} of quoted)` },
                  ]}
                />
                <dl className="dx-report-facts">
                  <Fact term="Awaiting feedback" value={view.conv.awaiting} />
                  <Fact term="Lost" value={view.conv.lost} />
                  <Fact term="Passed / rejected" value={view.conv.passed} />
                  <Fact term="Value quoted" value={usd(view.conv.quotedUsd)} />
                </dl>
              </Section>
            </div>
            <div className="col-lg-6 mb-3">
              <Section className="h-100 mb-0" title="Lost opportunity reasons" note="Bids that did not go ahead, by reason. Lost: the client went elsewhere. Passed: we declined.">
                {view.reasons.length ? (
                  <BarList
                    label="Lost opportunity reasons"
                    rows={view.reasons.map((r) => ({
                      key: r.reason,
                      label: r.reason,
                      note: r.lost ? 'Lost' : 'Passed',
                      value: r.count,
                      title: `${r.reason}: ${r.count} bid${r.count === 1 ? '' : 's'}, ${usd(r.valueUsd)} quoted`,
                    }))}
                  />
                ) : (
                  <p className="text-muted small mb-0">No bid was lost or passed in this period.</p>
                )}
              </Section>
            </div>
          </div>

          {kind !== 'pm' ? (
            <Section title="Sales performance" note="Per Sales owner: bids handled, quotes, wins, the order value and GM won, and how fast bids were picked up and quoted.">
              <div className="table-responsive">
                <table className="table table-sm table-bordered dx-table mb-0 dx-report-table">
                  <thead>
                    <tr>
                      <th scope="col">Sales owner</th>
                      <th scope="col" className="text-right">
                        Bids
                      </th>
                      <th scope="col" className="text-right">
                        Quoted
                      </th>
                      <th scope="col" className="text-right">
                        Won
                      </th>
                      <th scope="col" className="text-right">
                        Lost / passed
                      </th>
                      <th scope="col" className="text-right">
                        Win rate
                      </th>
                      <th scope="col" style={{ minWidth: 200 }}>
                        Revenue won
                      </th>
                      <th scope="col" className="text-right">
                        Avg GM
                      </th>
                      <th scope="col" className="text-right">
                        Median time to assign
                      </th>
                      <th scope="col" className="text-right">
                        Median time to quote
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.sales.map((s) => (
                      <tr key={s.name}>
                        <th scope="row">{s.name}</th>
                        <td className="text-right">{s.received}</td>
                        <td className="text-right">{s.quoted}</td>
                        <td className="text-right">{s.won}</td>
                        <td className="text-right">{s.lost + s.passed}</td>
                        <td className="text-right">{pct(s.winRate)}</td>
                        <td>
                          <InlineBar value={s.revenueUsd} max={Math.max(...view.sales.map((x) => x.revenueUsd), 1)} text={usd(s.revenueUsd)} />
                        </td>
                        <td className="text-right">{gmPct(s.gm)}</td>
                        <td className="text-right">{dur(s.assignTat)}</td>
                        <td className="text-right">{dur(s.quoteTat)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          ) : null}

          <Section title="PM performance" note="Per PM: orders handled, projects created and closed, how fast orders were assigned, and changes or value mismatches after the order.">
            {view.pms.length ? (
              <div className="table-responsive">
                <table className="table table-sm table-bordered dx-table mb-0 dx-report-table">
                  <thead>
                    <tr>
                      <th scope="col">PM</th>
                      <th scope="col" className="text-right">
                        Orders
                      </th>
                      <th scope="col" className="text-right">
                        Survey projects created
                      </th>
                      <th scope="col" className="text-right">
                        Closed at final value
                      </th>
                      <th scope="col" style={{ minWidth: 200 }}>
                        Order value
                      </th>
                      <th scope="col" className="text-right">
                        N ordered
                      </th>
                      <th scope="col" className="text-right">
                        N achieved
                      </th>
                      <th scope="col" className="text-right">
                        Median time to assign
                      </th>
                      <th scope="col" className="text-right">
                        Spec changes
                      </th>
                      <th scope="col" className="text-right">
                        Value mismatches
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.pms.map((p) => (
                      <tr key={p.name} className={p.assigned ? '' : 'text-muted'}>
                        <th scope="row">{p.name}</th>
                        <td className="text-right">{p.orders}</td>
                        <td className="text-right">{p.projects}</td>
                        <td className="text-right">{p.closed}</td>
                        <td>
                          <InlineBar value={p.valueUsd} max={Math.max(...view.pms.map((x) => x.valueUsd), 1)} text={usd(p.valueUsd)} />
                        </td>
                        <td className="text-right">{count(p.n)}</td>
                        <td className="text-right">{p.closed ? count(p.achievedN) : '—'}</td>
                        <td className="text-right">{p.assigned ? dur(p.assignTat) : '—'}</td>
                        <td className="text-right">{p.changes}</td>
                        <td className="text-right">{p.mismatches ? <span className="badge badge-danger">{p.mismatches}</span> : 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-muted small mb-0">No order in this period.</p>
            )}
          </Section>

          <div className="row">
            <div className="col-lg-7 mb-3">
              <Section title="CPI & GM by methodology" note="Orders by study type: the order value, the average CPI (weighted by N) and the expected GM." className="h-100 mb-0">
                {view.byStudy.length ? (
                  <div className="table-responsive">
                    <table className="table table-sm table-bordered dx-table mb-0 dx-report-table">
                      <thead>
                        <tr>
                          <th scope="col">Methodology</th>
                          <th scope="col" className="text-right">
                            Orders
                          </th>
                          <th scope="col" className="text-right">
                            Order value
                          </th>
                          <th scope="col" className="text-right">
                            Avg CPI
                          </th>
                          <th scope="col" style={{ minWidth: 170 }}>
                            Avg GM
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {view.byStudy.map((g) => (
                          <tr key={g.key || 'none'}>
                            <th scope="row">{g.label}</th>
                            <td className="text-right">{g.orders}</td>
                            <td className="text-right">{usd(g.revenueUsd)}</td>
                            <td className="text-right">{usd(g.cpiUsd)}</td>
                            <td>
                              {g.gm ? <Meter value={g.gm.avg} text={gmPct(g.gm.avg)} title={`GM ${gmPct(g.gm.min)} – ${gmPct(g.gm.max)} over ${g.gm.count} order${g.gm.count === 1 ? '' : 's'}`} /> : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-muted small mb-0">No order in this period.</p>
                )}
              </Section>
            </div>
            <div className="col-lg-5 mb-3">
              <Section title="Turnaround" note="From the bid coming in to the quote being sent." className="h-100 mb-0">
                <dl className="dx-report-facts mt-0 mb-3">
                  <Fact term="Median to quote" value={dur(view.tat.quote?.median)} />
                  <Fact term="Average to quote" value={dur(view.tat.quote?.avg)} />
                  <Fact term="Median to assign" value={dur(view.tat.assign?.median)} />
                </dl>
                {view.tat.quote ? (
                  <BarList label="Quotes by turnaround" rows={view.tat.buckets.map((b) => ({ key: b.key, label: b.label, value: b.count, title: `${b.label}: ${b.count} quote${b.count === 1 ? '' : 's'}` }))} />
                ) : (
                  <p className="text-muted small mb-0">No quote was sent in this period.</p>
                )}
              </Section>
            </div>
          </div>

          {kind !== 'pm' ? (
            <Section
              title="Pending workload"
              note="What is open now, whatever the period: bids in progress, quotes awaiting the client's feedback and follow-ups that are due."
              action={
                manager ? (
                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm"
                    onClick={autoAssign}
                    disabled={allocating || !view.load.unassigned}
                    title="Assign every unassigned bid to the team member with the fewest bids in progress"
                  >
                    {allocating ? <ButtonSpinner /> : <Icon name="people" size={16} className="mr-1" />}
                    Auto-assign {view.load.unassigned || ''} unassigned
                  </button>
                ) : null
              }
            >
              <div className="table-responsive">
                <table className="table table-sm table-bordered dx-table mb-2 dx-report-table">
                  <thead>
                    <tr>
                      <th scope="col">Sales owner</th>
                      <th scope="col" className="text-right">
                        In progress
                      </th>
                      <th scope="col" className="text-right">
                        Not acknowledged
                      </th>
                      <th scope="col" className="text-right">
                        Past the promised time
                      </th>
                      <th scope="col" className="text-right">
                        Awaiting feedback
                      </th>
                      <th scope="col" className="text-right">
                        Follow-ups due
                      </th>
                      <th scope="col" style={{ minWidth: 160 }}>
                        Open bids
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.load.people.map((p) => (
                      <tr key={p.name}>
                        <th scope="row">{p.name}</th>
                        <td className="text-right">{p.inProgress}</td>
                        <td className="text-right">{p.notAcknowledged}</td>
                        <td className="text-right">{p.overdue ? <span className="badge badge-danger">{p.overdue}</span> : 0}</td>
                        <td className="text-right">{p.awaitingFeedback}</td>
                        <td className="text-right">{p.followUpsDue ? <span className="badge badge-warning">{p.followUpsDue}</span> : 0}</td>
                        <td>
                          <InlineBar value={p.total} max={Math.max(...view.load.people.map((x) => x.total), 1)} text={String(p.total)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <small className="text-muted">
                {view.load.unassigned} open bid{view.load.unassigned === 1 ? '' : 's'} not assigned yet · {view.load.ordersWithoutPm} order
                {view.load.ordersWithoutPm === 1 ? '' : 's'} waiting for a PM.
              </small>
            </Section>
          ) : null}

          <Section title="Client-wise business" note="Bids, quotes and orders per client, most revenue first.">
            {view.clients.length ? (
              <>
                <div className="table-responsive">
                  <table className="table table-sm table-bordered dx-table mb-0 dx-report-table">
                    <thead>
                      <tr>
                        <th scope="col">Client</th>
                        <th scope="col" className="text-right">
                          Bids
                        </th>
                        <th scope="col" className="text-right">
                          Quoted
                        </th>
                        <th scope="col" className="text-right">
                          Won
                        </th>
                        <th scope="col" className="text-right">
                          Win rate
                        </th>
                        <th scope="col" style={{ minWidth: 200 }}>
                          Revenue
                        </th>
                        <th scope="col" className="text-right">
                          Avg GM
                        </th>
                        <th scope="col">Last bid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(allClients ? view.clients : view.clients.slice(0, 10)).map((c) => (
                        <tr key={c.client}>
                          <th scope="row">{c.client}</th>
                          <td className="text-right">{c.bids}</td>
                          <td className="text-right">{c.quoted}</td>
                          <td className="text-right">{c.won}</td>
                          <td className="text-right">{pct(c.winRate)}</td>
                          <td>
                            <InlineBar value={c.revenueUsd} max={Math.max(view.clients[0]?.revenueUsd || 0, 1)} text={usd(c.revenueUsd)} />
                          </td>
                          <td className="text-right">{gmPct(c.gm)}</td>
                          <td className="text-nowrap">{c.lastAt ? formatDate(c.lastAt) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {view.clients.length > 10 ? (
                  <button type="button" className="btn btn-link btn-sm px-0 mt-1" onClick={() => setAllClients((v) => !v)}>
                    {allClients ? 'Show the top 10' : `Show all ${view.clients.length} clients`}
                  </button>
                ) : null}
              </>
            ) : (
              <p className="text-muted small mb-0">No bid in this period.</p>
            )}
          </Section>
        </>
      )}
    </>
  );
}

function Section({ title, note, action, children, className = 'mb-3' }) {
  return (
    <section className={`card dx-inner-card dx-report-section ${className}`}>
      <div className="card-body">
        <div className="d-flex align-items-start justify-content-between flex-wrap mb-2">
          <div className="mr-2">
            <h6 className="dx-section-title mb-0">{title}</h6>
            {note ? <small className="text-muted">{note}</small> : null}
          </div>
          {action}
        </div>
        {children}
      </div>
    </section>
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

function Fact({ term, value }) {
  return (
    <div className="dx-report-fact">
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

// Ranked horizontal bars, one hue, the value printed at the bar's tip. A bar of zero draws nothing.
function BarList({ rows, label, format = count }) {
  const top = Math.max(1, ...rows.map((r) => r.value || 0));
  return (
    <ul className="dx-rbars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key} className="dx-rbar" title={r.title || `${r.label}: ${format(r.value)}`}>
          <span className="dx-rbar-label">
            {r.label}
            {r.note ? <span className="dx-rbar-note">{r.note}</span> : null}
          </span>
          <span className="dx-rbar-track">
            <span className="dx-rbar-fill" style={{ width: `${((r.value || 0) / top) * 82}%` }} />
            <span className="dx-rbar-value">{format(r.value)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// A thin bar inside a table cell, scaled to the column's largest value, with the figure beside it.
function InlineBar({ value, max, text }) {
  return (
    <span className="dx-inline-bar">
      <span className="dx-inline-bar-track" aria-hidden="true">
        <span className="dx-inline-bar-fill" style={{ width: `${Math.max(0, (value || 0) / max) * 100}%` }} />
      </span>
      <span className="dx-inline-bar-text">{text}</span>
    </span>
  );
}

// A percentage on a 0–100 track (the track a lighter step of the same hue).
function Meter({ value, text, title }) {
  return (
    <span className="dx-inline-bar" title={title}>
      <span className="dx-inline-bar-track dx-meter-track" aria-hidden="true">
        <span className="dx-inline-bar-fill" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </span>
      <span className="dx-inline-bar-text">{text}</span>
    </span>
  );
}
