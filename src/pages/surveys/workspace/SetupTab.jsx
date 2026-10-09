import { useOutletContext } from 'react-router-dom';
import ProjectSetupForm from '../../../components/surveys/form/ProjectSetupForm';
import SaveBar from '../../../components/ui/SaveBar';
import { Spinner } from '../../../components/ui/States';

export default function SetupTab() {
  const { survey, child, draft, options, saveDraft, discardDraft, showErrors, saving } = useOutletContext();
  if (!draft.form) return <Spinner className="py-5" />;

  return (
    <>
      {draft.serverError ? (
        <div className="alert alert-danger" role="alert">
          {draft.serverError.message}
        </div>
      ) : null}
      <div className="card dx-inner-card mb-3">
        <div className="card-body">
          <h6 className="dx-section-title">Project setup</h6>
          <p className="text-muted small mb-3">
            {child ? (
              <>
                These settings belong to <strong>{survey.projectName}</strong> and apply to all {survey.children.length} of its market(s). Settings
                for {child.code} only are under Markets.
              </>
            ) : (
              'Project-level settings shared by every market. Status is changed from the header so changes are confirmed before going live.'
            )}
          </p>
          <ProjectSetupForm f={draft} options={options} />
        </div>
      </div>
      <SaveBar
        dirty={draft.dirty}
        saving={saving}
        errorCount={draft.validation.count}
        onSave={saveDraft}
        onDiscard={discardDraft}
        onShowErrors={showErrors}
      />
    </>
  );
}
