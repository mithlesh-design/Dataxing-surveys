import { useMemo, useState } from 'react';
import Icon from '../../Icons';
import Pagination from '../../ui/Pagination';
import { SURVEY_STATUSES, countryName } from '../../../data/constants';
import { aggregateHits, dropoutPct, HIT, irPct } from '../../../utils/stats';
import { formatDateTime, formatLogWhen, fixed2 } from '../../../utils/format';
import { ACTION_BADGE, summarizeLog } from '../../../utils/changeLog';
import { downloadCsv } from '../../../utils/csv';
import { testLinkFor } from '../../../api/surveyApi';
import { OUTCOMES } from '../../../data/constants';

const STAT_HEADERS = ['Completes', 'Terminates', 'Over Quota', 'Quality Term.', 'PQ Terminated', 'Verisoul Blocked', 'Dropouts', 'Total Hits'];
const statCells = (s) => [s.completes, s.terminates, s.overQuota, s.qualityTerm, s.pqTerminated, s.verisoulBlocked, s.dropouts, s.hits];

const toLocalInput = (d) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function InFieldStats({ survey, markets }) {
  const [draft, setDraft] = useState({ from: '', to: '', status: '' });
  const [applied, setApplied] = useState({ from: '', to: '', status: '' });
  const error = draft.from && draft.to && draft.to < draft.from ? '"To" must be after "From".' : '';

  const rows = useMemo(() => {
    const fromTs = applied.from ? new Date(applied.from).getTime() : -Infinity;
    const toTs = applied.to ? new Date(applied.to).getTime() + 59999 : Infinity;
    const list = [];
    markets.forEach((child) => {
      [
        ['T', 'Test'],
        ['L', 'Live'],
      ].forEach(([mode, label]) => {
        if (applied.status === 'Test' && mode !== 'T') return;
        if (applied.status === 'Live' && mode !== 'L') return;
        if (applied.status && !['Test', 'Live'].includes(applied.status) && child.status !== applied.status) return;
        const stats = aggregateHits(
          survey.hits,
          (h) => h[HIT.CODE] === child.code && h[HIT.MODE] === mode && h[HIT.TS] >= fromTs && h[HIT.TS] <= toTs,
        );
        list.push({ key: `${child.code}-${mode}`, market: child.code, status: label, stats });
      });
    });
    return list;
  }, [survey.hits, markets, applied]);

  const total = rows.reduce(
    (acc, r) => statCells(r.stats).map((v, i) => acc[i] + v),
    STAT_HEADERS.map(() => 0),
  );

  const last24h = () => {
    const now = new Date();
    const next = { ...draft, from: toLocalInput(new Date(now.getTime() - 86400000)), to: toLocalInput(now) };
    setDraft(next);
    setApplied(next);
  };

  return (
    <div className="card dx-inner-card mb-4">
      <div className="card-body">
        <h6 className="dx-section-title">
          In-Field Stats <small className="text-muted">(live fieldwork by market)</small>
        </h6>
        <form
          className="form-row align-items-end mb-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!error) setApplied(draft);
          }}
        >
          <div className="col-12 col-sm-6 col-lg-3 dx-filter-field">
            <label htmlFor="ifs-from">From</label>
            <input
              id="ifs-from"
              type="datetime-local"
              className="form-control form-control-sm"
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </div>
          <div className="col-12 col-sm-6 col-lg-3 dx-filter-field">
            <label htmlFor="ifs-to">To</label>
            <input
              id="ifs-to"
              type="datetime-local"
              className={`form-control form-control-sm ${error ? 'is-invalid' : ''}`}
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
            {error ? <div className="invalid-feedback">{error}</div> : null}
          </div>
          <div className="col-12 col-sm-6 col-lg-3 dx-filter-field">
            <label htmlFor="ifs-status">Status</label>
            <select
              id="ifs-status"
              className="form-control form-control-sm"
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value })}
            >
              <option value="">All</option>
              {SURVEY_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="col-12 col-sm-6 col-lg-3 dx-filter-field">
            <button type="submit" className="btn btn-primary btn-sm rounded-pill px-3 mr-1" disabled={!!error}>
              Filter
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={last24h}>
              Last 24h
            </button>
          </div>
        </form>
        <div className="table-responsive">
          <table className="table table-sm table-bordered dx-table dx-stats-table mb-0">
            <thead>
              <tr>
                <th>Market</th>
                <th>Status</th>
                {STAT_HEADERS.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={STAT_HEADERS.length + 2} className="text-center text-muted py-3">
                    No fieldwork matches these filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.key}>
                    <td className="font-weight-bold" title={countryName(r.market)}>
                      {r.market}
                    </td>
                    <td>{r.status}</td>
                    {statCells(r.stats).map((v, i) => (
                      <td key={i}>{v}</td>
                    ))}
                  </tr>
                ))
              )}
              <tr className="dx-total-row">
                <td colSpan={2}>Total</td>
                {total.map((v, i) => (
                  <td key={i}>{v}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const exportHits = (survey, hits, filename) => {
  const partnerName = Object.fromEntries(survey.partners.map((p) => [p.id, p.name]));
  downloadCsv(
    filename,
    [
      { label: 'Respondent #', value: (r) => r.i },
      { label: 'Market', value: (r) => r.h[HIT.CODE] },
      { label: 'Mode', value: (r) => (r.h[HIT.MODE] === 'T' ? 'Test' : 'Live') },
      { label: 'Outcome', value: (r) => OUTCOMES[r.h[HIT.OUTCOME]] || 'Started' },
      { label: 'Partner', value: (r) => partnerName[r.h[HIT.PARTNER]] || '' },
      { label: 'Started At', value: (r) => formatDateTime(r.h[HIT.TS]) },
      { label: 'LOI (min)', value: (r) => (r.h[HIT.LOI] ? fixed2(r.h[HIT.LOI] / 60) : '') },
    ],
    hits.map((h, i) => ({ h, i: i + 1 })),
  );
};

export const exportAllUsers = (survey, child, toast) => {
  const hits = child ? survey.hits.filter((h) => h[HIT.CODE] === child.code) : survey.hits;
  if (!hits.length) {
    toast('warning', 'No respondents yet — nothing to export.');
    return;
  }
  exportHits(survey, hits, `${survey.projectName}${child ? `_${child.code}` : ''}-users.csv`);
  toast('success', `Exported ${hits.length} respondent record${hits.length === 1 ? '' : 's'}.`);
};

export const exportPartnerHits = (survey, partner, toast, child = null) => {
  const hits = survey.hits.filter((h) => h[HIT.PARTNER] === partner.id && (!child || h[HIT.CODE] === child.code));
  if (!hits.length) {
    toast('warning', `${partner.name} has no respondents yet.`);
    return;
  }
  exportHits(survey, hits, `${survey.projectName}-${partner.name.replace(/\W+/g, '_')}.csv`);
  toast('success', `Exported ${hits.length} ${partner.name} record${hits.length === 1 ? '' : 's'}.`);
};

export const partnerStatusLabel =(status) => ({ Live: 'Open', End: 'Closed' }[status] || status);

export const partnerMarketsLabel = (p) => (p.markets === 'all' ? 'All Markets' : p.markets.join(', ') || '—');

export const partnerServesMarket = (p, code) => p.markets === 'all' || p.markets.includes(code);

export function PartnerStatsCard({ survey, child, toast }) {
  const partners = survey.partners.filter((p) => !child || partnerServesMarket(p, child.code));
  if (!partners.length) return null;
  return (
    <div className="card dx-inner-card mb-4">
      <div className="card-body">
        <h6 className="dx-section-title">Partners:</h6>
        <div className="table-responsive">
          <table className="table table-sm table-bordered dx-table mb-0">
            <thead>
              <tr>
                <th>#</th>
                <th>Partner Name</th>
                <th>Markets</th>
                <th>Status</th>
                <th>Quota</th>
                <th>Completed</th>
                <th>Terminated</th>
                <th>Over Quota</th>
                <th>Quality Terminated</th>
                <th>PQ Terminated</th>
                <th>Verisoul Blocked</th>
                <th>Hits</th>
                <th>Dropout%</th>
                <th>IR%</th>
                <th>Export</th>
              </tr>
            </thead>
            <tbody>
              {partners.map((p, i) => {
                const hits = survey.hits.filter((h) => h[HIT.PARTNER] === p.id && (!child || h[HIT.CODE] === child.code));
                const s = aggregateHits(hits);
                return (
                  <tr key={p.id}>
                    <td>{i + 1}</td>
                    <td>{p.name}</td>
                    <td>
                      <span className="badge badge-secondary dx-market-badge">{partnerMarketsLabel(p)}</span>
                    </td>
                    <td>{partnerStatusLabel(p.status)}</td>
                    <td>{p.quota}</td>
                    <td>{s.completes}</td>
                    <td>{s.terminates}</td>
                    <td>{s.overQuota}</td>
                    <td>{s.qualityTerm}</td>
                    <td>{s.pqTerminated}</td>
                    <td>{s.verisoulBlocked}</td>
                    <td>{s.hits}</td>
                    <td>{fixed2(dropoutPct(s))}%</td>
                    <td>{s.completes + s.terminates ? `${irPct(s).toFixed(1)}%` : '-'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-success btn-sm dx-icon-only"
                        title={`Export ${p.name} respondents`}
                        aria-label={`Export ${p.name} respondents`}
                        onClick={() => exportPartnerHits(survey, p, toast, child)}
                      >
                        <Icon name="download" size={18} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const TEST_PAGE_SIZE = 5;

export function TestUsersCard({ survey, child, highlightId, toast }) {
  const [open, setOpen] = useState(true);
  const [page, setPage] = useState(1);
  const users = useMemo(
    () =>
      survey.testUsers
        .filter((u) => !child || u.code === child.code)
        .slice()
        .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1)),
    [survey.testUsers, child],
  );
  const pages = Math.max(1, Math.ceil(users.length / TEST_PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = users.slice((current - 1) * TEST_PAGE_SIZE, current * TEST_PAGE_SIZE);
  const childByCode = Object.fromEntries(survey.children.map((c) => [c.code, c]));

  const exportLinks = () => {
    downloadCsv(
      `${survey.projectName}${child ? `_${child.code}` : ''}-test-links.csv`,
      [
        { label: 'User Id', value: (u) => u.userId },
        { label: 'Market', value: (u) => u.code },
        { label: 'Status', value: (u) => u.status },
        { label: 'Started At', value: (u) => formatDateTime(u.startedAt) },
        { label: 'Link', value: (u) => testLinkFor(survey, childByCode[u.code] || {}, u.userId) },
      ],
      users,
    );
    toast('success', `Exported ${users.length} test link${users.length === 1 ? '' : 's'}.`);
  };

  return (
    <div className="card dx-inner-card mb-4">
      <div className="card-body">
        <div className="d-flex align-items-center justify-content-between mb-2">
          <button type="button" className="dx-collapse-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <span className={`dx-caret ${open ? 'open' : ''}`}>{'▸'}</span> Test Users:
          </button>
          {open && users.length ? (
            <button type="button" className="btn btn-success btn-sm" onClick={exportLinks}>
              Export Test Links
            </button>
          ) : null}
        </div>
        {open ? (
          users.length === 0 ? (
            <p className="text-center text-muted mb-0 py-2">No test users yet</p>
          ) : (
            <>
              <div className="table-responsive">
                <table className="table table-bordered dx-table mb-0">
                  <thead>
                    <tr>
                      <th>S.No</th>
                      <th>User Id</th>
                      {!child ? <th>Market</th> : null}
                      <th>Status</th>
                      <th>Started At</th>
                      <th>Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((u, i) => {
                      const link = testLinkFor(survey, childByCode[u.code] || {}, u.userId);
                      return (
                        <tr key={u.id} className={u.id === highlightId ? 'dx-row-highlight' : ''}>
                          <td>{(current - 1) * TEST_PAGE_SIZE + i + 1}</td>
                          <td className="text-break">{u.userId}</td>
                          {!child ? <td>{u.code}</td> : null}
                          <td>{u.status}</td>
                          <td>{formatDateTime(u.startedAt)}</td>
                          <td>
                            {link ? (
                              <a href={link} target="_blank" rel="noopener noreferrer">
                                Click here to start survey
                              </a>
                            ) : (
                              <span className="text-muted">No test URL</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {pages > 1 ? <Pagination page={current} totalPages={pages} onChange={setPage} /> : null}
            </>
          )
        ) : null}
      </div>
    </div>
  );
}

const LOG_PREVIEW = 5;

// `limit` = number of rows shown before "View all"; pass null to always show everything.
export function ChangeLogCard({ entries: unsorted, limit = LOG_PREVIEW, title = 'Change Log', toolbar = null }) {
  const [all, setAll] = useState(false);
  const entries = useMemo(() => unsorted.slice().sort((a, b) => (a.at < b.at ? 1 : -1)), [unsorted]);
  const cap = limit === null ? Infinity : limit;
  const visible = all ? entries : entries.slice(0, cap);
  return (
    <div className="card dx-inner-card mb-2">
      <div className="card-body">
        <div className="d-flex align-items-center justify-content-between flex-wrap mb-2">
          <h6 className="dx-section-title mb-0">{title}</h6>
          {toolbar}
          {entries.length > cap ? (
            <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setAll((a) => !a)}>
              {all ? 'Show less' : `View all (${entries.length})`}
            </button>
          ) : null}
        </div>
        {entries.length === 0 ? (
          <p className="text-muted mb-0">No changes match.</p>
        ) : (
          <div className="table-responsive">
            <table className="table table-sm table-bordered dx-table mb-0">
              <thead>
                <tr>
                  <th style={{ width: 140 }}>When</th>
                  <th style={{ width: 140 }}>Who</th>
                  <th style={{ width: 110 }}>Action</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr key={e.id}>
                    <td>{formatLogWhen(e.at)}</td>
                    <td>{e.who}</td>
                    <td>
                      <span className={`badge ${ACTION_BADGE[e.action] || 'badge-secondary'}`}>{e.action}</span>
                    </td>
                    <td className="text-break">{summarizeLog(e)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
