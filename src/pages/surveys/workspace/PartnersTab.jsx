import { Fragment, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import Icon from '../../../components/Icons';
import { ButtonSpinner } from '../../../components/ui/States';
import { childNameOf, surveyApi } from '../../../api/surveyApi';
import { useApp } from '../../../context/AppContext';
import { aggregateHits, dropoutPct, HIT, irPct } from '../../../utils/stats';
import { copyText, partnerEntryLink } from '../../../utils/links';
import { exportPartnerHits, partnerMarketsLabel, partnerServesMarket, partnerStatusLabel } from '../../../components/surveys/details/InsightCards';

export default function PartnersTab() {
  const { survey, child, reload, basePath, options } = useOutletContext();
  const { toast, confirm, currentUser } = useApp();
  const [linksFor, setLinksFor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const allAssigned = options.partners.every((d) => survey.partners.some((p) => p.partnerId === d.id));
  // A child project only lists the partners that send traffic to its market, with that market's numbers.
  const partners = child ? survey.partners.filter((p) => partnerServesMarket(p, child.code)) : survey.partners;

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  const remove = async (p) => {
    const ok = await confirm({
      title: 'Delete partner?',
      message: (
        <>
          Remove <strong>{p.name}</strong> from <strong>{survey.projectName}</strong>? Its entry links stop working for every market. Fieldwork already
          collected is kept.
        </>
      ),
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;
    setDeleting(p.id);
    try {
      await surveyApi.removePartner(survey.id, p.id, currentUser.name);
      toast('success', `${p.name} removed.`);
      if (linksFor === p.id) setLinksFor(null);
      await reload();
    } catch (err) {
      toast('error', err.message);
    } finally {
      setDeleting(null);
    }
  };

  const marketsOf = (p) => survey.children.filter((c) => (!child || c.code === child.code) && partnerServesMarket(p, c.code));

  const copyAll = async (p) => {
    const text = marketsOf(p)
      .map((c) => `${c.code}: ${partnerEntryLink(p, c)}`)
      .join('\n');
    const ok = await copyText(text);
    toast(ok ? 'success' : 'error', ok ? `Copied ${marketsOf(p).length} link(s) for ${p.name}.` : 'Copy failed. Select the links manually.');
  };

  return (
    <div className="card dx-inner-card">
      <div className="card-body">
        <div className="d-flex flex-wrap justify-content-between align-items-center mb-3">
          <div>
            <h6 className="dx-section-title mb-1">Partners</h6>
            <small className="text-muted">
              {child
                ? `Partners sending traffic to ${child.code}. Partners belong to ${survey.projectName}; edits apply to every market they serve.`
                : 'Partners assigned to all markets cascade to every child survey automatically.'}
            </small>
          </div>
          <div className="mt-2 mt-md-0">
            <button type="button" className="btn btn-outline-secondary btn-sm mr-2" onClick={refresh} disabled={refreshing}>
              {refreshing ? <ButtonSpinner /> : <Icon name="refresh" size={16} className="mr-1" />}
              Refresh
            </button>
            {allAssigned ? (
              <span className="text-muted small">All partners are assigned</span>
            ) : (
              <Link to={`${basePath}/partners/new`} className="btn btn-primary rounded-pill px-3 btn-sm">
                + Add partner
              </Link>
            )}
          </div>
        </div>

        <div className="table-responsive">
          <table className={`table table-sm table-bordered dx-table mb-0 ${refreshing ? 'dx-dim' : ''}`}>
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
                <th>Dropout %</th>
                <th>IR %</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {partners.length === 0 ? (
                <tr>
                  <td colSpan={15} className="text-center text-muted py-4">
                    {child ? `No partners send traffic to ${child.code} yet.` : 'No partners assigned yet.'}{' '}
                    <Link to={`${basePath}/partners/new`}>Add a partner</Link> to start sending traffic.
                  </td>
                </tr>
              ) : (
                partners.map((p, i) => {
                  const s = aggregateHits(survey.hits, (h) => h[HIT.PARTNER] === p.id && (!child || h[HIT.CODE] === child.code));
                  return (
                    <Fragment key={p.id}>
                      <tr>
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
                        <td>{dropoutPct(s).toFixed(1)}%</td>
                        <td>{s.completes + s.terminates ? `${irPct(s).toFixed(1)}%` : '-'}</td>
                        <td className="text-nowrap">
                          <Link to={`${basePath}/partners/${p.id}`} className="btn btn-outline-primary btn-sm mr-1">
                            Edit
                          </Link>
                          <button
                            type="button"
                            className={`btn btn-sm mr-1 ${linksFor === p.id ? 'btn-info' : 'btn-outline-info'}`}
                            aria-expanded={linksFor === p.id}
                            onClick={() => setLinksFor(linksFor === p.id ? null : p.id)}
                          >
                            Links
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-success btn-sm mr-1"
                            title={`Export ${p.name} respondents`}
                            onClick={() => exportPartnerHits(survey, p, toast, child)}
                          >
                            Export
                          </button>
                          <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => remove(p)} disabled={deleting === p.id}>
                            {deleting === p.id ? <ButtonSpinner /> : null}
                            Delete
                          </button>
                        </td>
                      </tr>
                      {linksFor === p.id ? (
                        <tr className="dx-links-row">
                          <td colSpan={15}>
                            <div className="d-flex justify-content-between align-items-center mb-2">
                              <strong>Survey Links &mdash; {p.name}</strong>
                              <button type="button" className="btn btn-primary btn-sm rounded-pill px-3" onClick={() => copyAll(p)}>
                                Copy All Links
                              </button>
                            </div>
                            {marketsOf(p).length === 0 ? (
                              <small className="text-muted">This partner is not assigned to any current market.</small>
                            ) : (
                              marketsOf(p).map((c) => {
                                const link = partnerEntryLink(p, c);
                                return (
                                  <div className="d-flex align-items-start mb-1" key={c.code}>
                                    <span className="badge badge-primary mr-2 mt-1" title={childNameOf(survey, c)}>
                                      {c.code}
                                    </span>
                                    <span className="text-primary text-break flex-grow-1 small">{link}</span>
                                    <button
                                      type="button"
                                      className="btn btn-outline-secondary btn-sm ml-2 py-0"
                                      onClick={async () => {
                                        const ok = await copyText(link);
                                        toast(ok ? 'success' : 'error', ok ? `${c.code} link copied.` : 'Copy failed.');
                                      }}
                                    >
                                      Copy
                                    </button>
                                  </div>
                                );
                              })
                            )}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
