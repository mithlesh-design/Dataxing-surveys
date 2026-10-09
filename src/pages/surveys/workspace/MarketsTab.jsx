import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import MarketsEditor from '../../../components/surveys/MarketsEditor';
import SaveBar from '../../../components/ui/SaveBar';
import { Spinner } from '../../../components/ui/States';
import { createSurveyPath } from '../../../utils/routes';

export default function MarketsTab() {
  const { code } = useParams();
  const navigate = useNavigate();
  const { survey, child, draft, options, reload, saveDraft, discardDraft, showErrors, saving, basePath } = useOutletContext();
  if (!draft.form) return <Spinner className="py-5" />;

  return (
    <>
      {draft.serverError ? (
        <div className="alert alert-danger" role="alert">
          {draft.serverError.message}
        </div>
      ) : null}
      <MarketsEditor
        f={draft}
        options={options}
        survey={survey}
        selected={child ? child.code : code}
        lockCode={child ? child.code : null}
        onSelect={(next) => {
          if (!child) navigate(next ? `${basePath}/markets/${next}` : `${basePath}/markets`);
        }}
        newMarketStatus="Test"
        onStatusChanged={reload}
        onDuplicate={(child) => navigate(createSurveyPath({ cloneFrom: survey.id, market: child.id }))}
      />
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
