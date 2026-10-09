import { useCallback, useEffect, useMemo } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom';
import Select from 'react-select';
import PartnerForm from '../../../components/surveys/form/PartnerForm';
import { selectPortalProps, selectStyles } from '../../../components/ui/FormBits';

// Full-page Add / Edit partner (replaces the stacked "Add Partner" modal).
export default function PartnerFormPage() {
  const { partnerId } = useParams();
  const [search, setSearch] = useSearchParams();
  const navigate = useNavigate();
  const { survey, child, options, reload, basePath, setPageGuard, bypass } = useOutletContext();
  const isNew = !partnerId;
  const row = isNew ? null : survey.partners.find((p) => p.id === partnerId);
  const directoryId = search.get('partner') || '';
  const directory = isNew ? options.partners.find((d) => d.id === directoryId) : null;
  const available = options.partners.filter((d) => !survey.partners.some((p) => p.partnerId === d.id));
  const partnersPath = `${basePath}/partners`;
  // From a child project, a new partner starts assigned to that market only.
  const defaultMarkets = useMemo(() => (child ? [child.code] : 'all'), [child]);

  const onDirtyChange = useCallback(
    (dirty) => setPageGuard({ dirty, message: 'Your partner settings have not been saved. Leave without saving?' }),
    [setPageGuard],
  );

  // Release the guard when this page unmounts.
  useEffect(() => () => setPageGuard({ dirty: false, message: '' }), [setPageGuard]);

  const leave = () => {
    bypass();
    setPageGuard({ dirty: false, message: '' });
    navigate(partnersPath);
  };

  const title = isNew ? 'Add partner' : `Edit partner${row ? `: ${row.name}` : ''}`;

  return (
    <>
      <Link to={partnersPath} className="dx-back-link">
        &larr; Back to partners
      </Link>
      <div className="card dx-inner-card">
        <div className="card-body">
          <h5 className="dx-page-subtitle">
            {title}
            {directory ? (
              <>
                : <span className="text-info">{directory.name}</span>
              </>
            ) : null}
          </h5>

          {!isNew && !row ? (
            <div className="alert alert-warning mb-0">
              This partner is no longer assigned to the survey. <Link to={partnersPath}>Back to partners</Link>
            </div>
          ) : isNew && !available.length ? (
            <div className="alert alert-info mb-0">
              Every partner is already assigned to this survey. <Link to={partnersPath}>Back to partners</Link>
            </div>
          ) : (
            <>
              {isNew ? (
                <div className="form-group dx-field dx-partner-picker">
                  <label htmlFor="partner-picker">Partner*</label>
                  <Select
                    inputId="partner-picker"
                    options={available.map((d) => ({ value: d.id, label: d.name }))}
                    value={directory ? { value: directory.id, label: directory.name } : null}
                    onChange={(o) => setSearch(o ? { partner: o.value } : {}, { replace: true })}
                    placeholder="Select partner to add..."
                    styles={selectStyles(false)}
                    {...selectPortalProps}
                  />
                  <small className="form-text text-muted">Redirect URLs are pre-filled from the partner&apos;s profile; adjust them for this survey if needed.</small>
                </div>
              ) : null}
              {directory || row ? (
                <PartnerForm
                  key={row ? row.id : directory.id}
                  survey={survey}
                  directory={directory}
                  row={row}
                  defaultMarkets={defaultMarkets}
                  onDirtyChange={onDirtyChange}
                  onCancel={() => navigate(partnersPath)}
                  onSaved={async () => {
                    await reload();
                    leave();
                  }}
                />
              ) : (
                <p className="text-muted mb-0">Choose a partner to configure its redirect URLs, quota and market assignment.</p>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
