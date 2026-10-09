import { useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import Icon from '../../../components/Icons';
import { ButtonSpinner } from '../../../components/ui/States';
import { ButtonTabs } from '../../../components/ui/Tabs';
import { StatusDot } from '../../../components/surveys/MarketsEditor';
import { TestUsersCard } from '../../../components/surveys/details/InsightCards';
import { childNameOf, surveyApi, testLinkFor } from '../../../api/surveyApi';
import { countryName } from '../../../data/constants';
import { useApp } from '../../../context/AppContext';
import { copyText } from '../../../utils/links';

// QA area: run tests per market and review the test users they produce. A child project tests only its own market.
export default function TestingTab() {
  const { survey, child, reload, basePath } = useOutletContext();
  const { toast } = useApp();
  const [search, setSearch] = useSearchParams();
  const [busy, setBusy] = useState(null);
  const [highlightId, setHighlightId] = useState(null);
  const marketCode = child ? child.code : search.get('market') || '';
  const selected = survey.children.find((c) => c.code === marketCode) || null;
  const markets = selected ? [selected] : survey.children;

  const copyTestLink = async (child) => {
    const link = child.useUniqueLinks && child.testLinks.length ? child.testLinks[0] : child.testUrl;
    if (!link) {
      toast('error', `${child.code} has no Survey Test URL yet. Add one in Markets.`);
      return;
    }
    const ok = await copyText(link);
    toast(ok ? 'success' : 'error', ok ? `${child.code} test link copied.` : 'Could not copy the link.');
  };

  const runTest = async (child) => {
    // Open synchronously so the browser treats it as user-initiated, then point it at the test link.
    const win = window.open('about:blank', '_blank');
    setBusy(child.code);
    try {
      const user = await surveyApi.createTestUser(survey.id, child.id);
      if (win) {
        win.opener = null;
        win.location.href = testLinkFor(survey, child, user.userId);
      }
      setHighlightId(user.id);
      toast('success', `Test user created for ${childNameOf(survey, child)}.`);
      await reload();
    } catch (err) {
      win?.close();
      toast('error', err.message);
    } finally {
      setBusy(null);
    }
  };

  if (!survey.children.length) {
    return (
      <div className="card dx-inner-card">
        <div className="card-body text-center py-5">
          <h6>No markets to test</h6>
          <p className="text-muted">
            <Link to={`${basePath}/markets`}>Add a market</Link> with a Survey Test URL first.
          </p>
        </div>
      </div>
    );
  }

  const chipItems = [
    { value: '', label: 'All markets', count: survey.testUsers.length },
    ...survey.children.map((c) => ({ value: c.code, label: c.code, count: survey.testUsers.filter((u) => u.code === c.code).length })),
  ];

  return (
    <>
      {child ? null : (
        <ButtonTabs
          items={chipItems}
          value={selected ? selected.code : ''}
          onChange={(v) => setSearch(v ? { market: v } : {}, { replace: true })}
          label="Market"
        />
      )}
      <div className="card dx-inner-card mb-4">
        <div className="card-body">
          <h6 className="dx-section-title">Run tests</h6>
          <div className="dx-test-list">
            {markets.map((c) => {
              const tested = survey.testUsers.some((u) => u.code === c.code);
              const target = c.useUniqueLinks ? `${c.testLinks.length} unique test link(s)` : c.testUrl;
              return (
                <div className="dx-test-row" key={c.id}>
                  <div className="dx-test-market">
                    <StatusDot status={c.status} />
                    <strong>{c.code}</strong> <span className="text-muted">{countryName(c.code)}</span>
                    {tested ? (
                      <span className="badge badge-success ml-2">tested</span>
                    ) : (
                      <span className="badge badge-warning ml-2">not tested</span>
                    )}
                    <div className="small text-muted text-break">{target || 'No test URL configured'}</div>
                  </div>
                  <div className="dx-test-actions">
                    <button type="button" className="btn btn-outline-info btn-sm mr-1" onClick={() => copyTestLink(c)}>
                      <Icon name="copy" size={16} className="mr-1" />
                      Copy Test Link
                    </button>
                    <button type="button" className="btn btn-info btn-sm" onClick={() => runTest(c)} disabled={busy === c.code}>
                      {busy === c.code ? <ButtonSpinner /> : <Icon name="list" size={16} className="mr-1" />}
                      Run Test
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <TestUsersCard key={selected ? selected.code : 'all'} survey={survey} child={selected} highlightId={highlightId} toast={toast} />
    </>
  );
}
