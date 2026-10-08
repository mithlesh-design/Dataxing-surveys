import { Link, useOutletContext } from 'react-router-dom';
import Icon from '../../../components/Icons';
import { InFieldStats, PartnerStatsCard, exportAllUsers } from '../../../components/surveys/details/InsightCards';
import { useApp } from '../../../context/AppContext';

// Monitoring: live fieldwork by market and partner performance.
export default function FieldworkTab() {
  const { survey, basePath } = useOutletContext();
  const { toast } = useApp();
  return (
    <>
      <div className="d-flex justify-content-end mb-3">
        <button type="button" className="btn btn-info btn-sm" onClick={() => exportAllUsers(survey, null, toast)}>
          <Icon name="download" size={16} className="mr-1" />
          Export All Users
        </button>
      </div>
      {survey.children.length ? (
        <InFieldStats survey={survey} markets={survey.children} />
      ) : (
        <div className="alert alert-info">No markets yet, so there is no fieldwork to show.</div>
      )}
      {survey.partners.length ? (
        <PartnerStatsCard survey={survey} child={null} toast={toast} />
      ) : (
        <div className="card dx-inner-card mb-4">
          <div className="card-body text-muted">
            No partners assigned. <Link to={`${basePath}/partners/new`}>Add a partner</Link> to see partner performance here.
          </div>
        </div>
      )}
    </>
  );
}
