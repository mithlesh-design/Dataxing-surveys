import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import Icon from '../../../components/Icons';
import { ButtonSpinner } from '../../../components/ui/States';
import { audienceLabel, emailScheduleStatus, surveyApi } from '../../../api/surveyApi';
import { PANEL_COUNTRY_CODES, countryName, isPanelCountry } from '../../../data/constants';
import { useApp } from '../../../context/AppContext';
import { formatDateTime } from '../../../utils/format';

const STATUS_BADGE = { Scheduled: 'badge-info', Sent: 'badge-success', Cancelled: 'badge-secondary' };

// Child project only: email templates and scheduled email invites to this market's DataXing panelists.
export default function ScheduleTab() {
  const { survey, child, reload, basePath } = useOutletContext();
  const { toast, confirm, currentUser } = useApp();
  const [busy, setBusy] = useState(null);

  if (!isPanelCountry(child.code)) {
    return (
      <div className="card dx-inner-card">
        <div className="card-body text-center py-5">
          <h6>Email scheduling is not available for {countryName(child.code)}</h6>
          <p className="text-muted mb-0">
            Email invites go to DataXing panelists, so templates and schedules exist only in the panel markets:{' '}
            {PANEL_COUNTRY_CODES.map(countryName).join(', ')}. Respondents in {countryName(child.code)} come from partners.
          </p>
        </div>
      </div>
    );
  }

  const templates = survey.emailTemplates.filter((t) => t.code === child.code).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  const activeTemplates = templates.filter((t) => t.active);
  const schedules = survey.emailSchedules.filter((e) => e.code === child.code).sort((a, b) => (a.sendAt < b.sendAt ? 1 : -1));
  const emailOn = !!child.sendSurvey?.email;
  const canSchedule = emailOn && activeTemplates.length > 0;
  const pendingFor = (t) => schedules.filter((e) => e.templateId === t.id && emailScheduleStatus(e) === 'Scheduled').length;

  const removeTemplate = async (t) => {
    const ok = await confirm({
      title: 'Delete template?',
      message: (
        <>
          Delete <strong>{t.name}</strong>? Emails already sent with it stay in the list below.
        </>
      ),
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;
    setBusy(t.id);
    try {
      await surveyApi.deleteEmailTemplate(survey.id, t.id, currentUser.name);
      toast('success', `${t.name} deleted.`);
      await reload();
    } catch (err) {
      toast('error', err.message);
    } finally {
      setBusy(null);
    }
  };

  const cancelEmail = async (e) => {
    const ok = await confirm({
      title: 'Cancel scheduled email?',
      message: (
        <>
          The <strong>{e.templateName}</strong> email to {audienceLabel(e).toLowerCase()} on <strong>{formatDateTime(e.sendAt)}</strong> will not be
          sent.
        </>
      ),
      confirmText: 'Cancel email',
      cancelText: 'Keep it',
      variant: 'danger',
    });
    if (!ok) return;
    setBusy(e.id);
    try {
      await surveyApi.cancelEmailSchedule(survey.id, e.id, currentUser.name);
      toast('success', 'Scheduled email cancelled.');
      await reload();
    } catch (err) {
      toast('error', err.message);
    } finally {
      setBusy(null);
    }
  };

  let scheduleHint = '';
  if (!emailOn) scheduleHint = 'Turn on Email for this market first.';
  else if (!activeTemplates.length) scheduleHint = 'Create an active email template first.';

  return (
    <>
      {!emailOn ? (
        <div className="alert alert-warning d-flex justify-content-between align-items-center flex-wrap" role="alert">
          <span className="mr-3">
            Email is not enabled for {child.code}, so emails cannot be scheduled. Turn it on under <strong>Markets › Send Survey</strong>.
          </span>
          <Link to={`${basePath}/markets`} className="btn btn-outline-dark btn-sm">
            Open Markets
          </Link>
        </div>
      ) : null}

      <div className="card dx-inner-card mb-4">
        <div className="card-body">
          <div className="d-flex flex-wrap justify-content-between align-items-center mb-3">
            <div>
              <h6 className="dx-section-title mb-1">Email templates</h6>
              <small className="text-muted">Invite emails for {countryName(child.code)} panelists. Only active templates can be scheduled.</small>
            </div>
            <Link to={`${basePath}/schedule/templates/new`} className="btn btn-primary rounded-pill px-3 btn-sm mt-2 mt-md-0">
              <Icon name="add" size={16} className="mr-1" />
              Create Email Template
            </Link>
          </div>
          <div className="table-responsive">
            <table className="table table-sm table-bordered dx-table mb-0">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Subject</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {templates.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-muted py-4">
                      No email templates yet. <Link to={`${basePath}/schedule/templates/new`}>Create one</Link> to start scheduling invites.
                    </td>
                  </tr>
                ) : (
                  templates.map((t) => {
                    const pending = pendingFor(t);
                    return (
                      <tr key={t.id}>
                        <td>{t.name}</td>
                        <td className="text-break">{t.subject}</td>
                        <td>
                          <span className={`badge ${t.active ? 'badge-success' : 'badge-secondary'}`}>{t.active ? 'Active' : 'Inactive'}</span>
                        </td>
                        <td>{formatDateTime(t.updatedAt)}</td>
                        <td className="text-nowrap">
                          <Link to={`${basePath}/schedule/templates/${t.id}`} className="btn btn-outline-primary btn-sm mr-1">
                            Edit
                          </Link>
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm"
                            onClick={() => removeTemplate(t)}
                            disabled={busy === t.id || pending > 0}
                            title={pending ? `Used by ${pending} scheduled email(s). Cancel them before deleting.` : undefined}
                          >
                            {busy === t.id ? <ButtonSpinner /> : null}
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card dx-inner-card mb-4">
        <div className="card-body">
          <div className="d-flex flex-wrap justify-content-between align-items-center mb-3">
            <div>
              <h6 className="dx-section-title mb-1">Scheduled emails</h6>
              <small className="text-muted">An email is marked Sent once its send time has passed.</small>
            </div>
            <div className="text-md-right mt-2 mt-md-0">
              {canSchedule ? (
                <Link to={`${basePath}/schedule/emails/new`} className="btn btn-primary rounded-pill px-3 btn-sm">
                  <Icon name="add" size={16} className="mr-1" />
                  Schedule Email
                </Link>
              ) : (
                <>
                  <button type="button" className="btn btn-primary rounded-pill px-3 btn-sm" disabled>
                    <Icon name="add" size={16} className="mr-1" />
                    Schedule Email
                  </button>
                  <small className="d-block text-muted mt-1">{scheduleHint}</small>
                </>
              )}
            </div>
          </div>
          <div className="table-responsive">
            <table className="table table-sm table-bordered dx-table mb-0">
              <thead>
                <tr>
                  <th>Send at</th>
                  <th>Template</th>
                  <th>Audience</th>
                  <th>Status</th>
                  <th>Created by</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {schedules.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-muted py-4">
                      No emails scheduled for {child.code} yet.
                    </td>
                  </tr>
                ) : (
                  schedules.map((e) => {
                    const status = emailScheduleStatus(e);
                    return (
                      <tr key={e.id}>
                        <td className="text-nowrap">{formatDateTime(e.sendAt)}</td>
                        <td>{e.templateName}</td>
                        <td>{audienceLabel(e)}</td>
                        <td>
                          <span className={`badge ${STATUS_BADGE[status]}`}>{status}</span>
                        </td>
                        <td>{e.createdBy}</td>
                        <td className="text-nowrap">
                          {status === 'Scheduled' ? (
                            <>
                              <Link to={`${basePath}/schedule/emails/${e.id}`} className="btn btn-outline-primary btn-sm mr-1">
                                Edit
                              </Link>
                              <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => cancelEmail(e)} disabled={busy === e.id}>
                                {busy === e.id ? <ButtonSpinner /> : null}
                                Cancel
                              </button>
                            </>
                          ) : (
                            <span className="text-muted small">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
