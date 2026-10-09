import { Link, useOutletContext } from 'react-router-dom';
import Icon from '../../../components/Icons';
import { InFieldStats, PartnerStatsCard, exportAllUsers, partnerServesMarket } from '../../../components/surveys/details/InsightCards';
import { useApp } from '../../../context/AppContext';

// Monitoring: live fieldwork by market and partner performance (one market in a child project).
export default function FieldworkTab() {
  const { survey, child, basePath } = useOutletContext();
  const { toast } = useApp();
  const markets = child ? [child] : survey.children;
  const hasPartners = child ? survey.partners.some((p) => partnerServesMarket(p, child.code)) : survey.partners.length > 0;
  return (
    <>
      <div className="d-flex justify-content-end mb-3">
        <button type="button" className="btn btn-info btn-sm" onClick={() => exportAllUsers(survey, child, toast)}>
          <Icon name="download" size={16} className="mr-1" />
          {child ? 'Export Users' : 'Export All Users'}
        </button>
      </div>
      {markets.length ? (
        <InFieldStats key={child ? child.code : 'all'} survey={survey} markets={markets} />
      ) : (
        <div className="alert alert-info">No markets yet, so there is no fieldwork to show.</div>
      )}
      {hasPartners ? (
        <PartnerStatsCard survey={survey} child={child} toast={toast} />
      ) : (
        <div className="card dx-inner-card mb-4">
          <div className="card-body text-muted">
            {child ? `No partners send traffic to ${child.code}.` : 'No partners assigned.'}{' '}
            <Link to={`${basePath}/partners/new`}>Add a partner</Link> to see partner performance here.
          </div>
        </div>
      )}
    </>
  );
}
