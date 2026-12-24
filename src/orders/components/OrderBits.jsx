import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icons';
import { PM_NAMES } from '../../data/constants';
import { pmEmail } from '../../data/users';
import { useApp } from '../../context/AppContext';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../../bidding/api/biddingApi';
import { UNASSIGNED } from '../../bidding/constants';
import { ASSIGN_TARGET_LABEL, ORDER_STATUS_BADGE, assignmentTime, durationLabel } from '../../bidding/orders';
import { createSurveyPath, surveyPath } from '../../utils/routes';

// Who the order targets: its audiences with their devices. LOI and IR are shown once when every audience shares
// them, and in a table against each audience when they differ.
export function Targeting({ targeting }) {
  const { audiences, groups, loi, ir, perAudience, device, special } = targeting;
  const shared = [loi && `LOI ${loi}`, ir && `IR ${ir}`].filter(Boolean).join(' · ');
  return (
    <>
      {perAudience ? (
        <table className="dx-ord-audiences">
          <thead>
            <tr>
              <th scope="col">Audience</th>
              {loi ? null : <th scope="col">LOI</th>}
              {ir ? null : <th scope="col">IR</th>}
            </tr>
          </thead>
          <tbody>
            {audiences.map((a, i) => (
              <tr key={i}>
                <td title={a.label}>{a.label || '—'}</td>
                {loi ? null : <td className="text-nowrap">{a.loi || '—'}</td>}
                {ir ? null : <td className="text-nowrap">{a.ir || '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="dx-ord-target" title={groups.join('\n')}>
          {groups.join(' · ') || '—'}
        </div>
      )}
      {shared ? <div className="dx-bid-subnote">{shared}</div> : null}
      {device ? <div className="dx-bid-subnote">{device}</div> : null}
      {special ? <div className="dx-bid-subnote dx-ord-sr">SR: {special}</div> : null}
    </>
  );
}

// What needs attention after the order: open Sales requests, an N revision to approve, a value mismatch.
export function OrderFlags({ order }) {
  const flags = [];
  if (order.openRequests) flags.push({ key: 'req', cls: 'badge-warning', text: 'Sales input requested', title: 'The PM asked Sales for input on a change' });
  if (order.pendingRevision) flags.push({ key: 'rev', cls: 'badge-warning', text: 'N revision pending', title: 'An N revision is waiting for approval' });
  if (order.closureCheck?.mismatch) flags.push({ key: 'mis', cls: 'badge-danger', text: 'Value mismatch', title: 'The closing value differs from the approved order value' });
  if (order.changes?.length && !order.openRequests) flags.push({ key: 'chg', cls: 'badge-light', text: `${order.changes.length} change${order.changes.length === 1 ? '' : 's'}`, title: 'Specs changed after the order' });
  if (!flags.length) return null;
  return (
    <div className="dx-ord-flags">
      {flags.map((f) => (
        <span key={f.key} className={`badge ${f.cls}`} title={f.title}>
          {f.text}
        </span>
      ))}
    </div>
  );
}

export function OrderStatusBadge({ status }) {
  return <span className={`badge ${ORDER_STATUS_BADGE[status] || 'badge-secondary'} dx-ord-status`}>{status}</span>;
}

// "Waiting 40m" for an unassigned order, "Assigned in 25m" once a PM has it (see orders.assignmentTime).
export function AssignTime({ order, now }) {
  const t = assignmentTime(order, now);
  const title = order.pmName && order.firstAssignedAt ? `First assigned ${formatDateTime(order.firstAssignedAt)}. ${ASSIGN_TARGET_LABEL}` : ASSIGN_TARGET_LABEL;
  return (
    <span className={`dx-ord-time dx-ord-time-${t.tone}`} title={title}>
      {t.label}
    </span>
  );
}

// Inline PM dropdown for an order. Saves as soon as it changes; the API records the time to assign.
export function PmAssignSelect({ order, onChanged, id, className = '' }) {
  const { toast, currentUser } = useApp();
  const [saving, setSaving] = useState(false);

  const change = async (e) => {
    const pm = e.target.value === UNASSIGNED ? '' : e.target.value;
    if (pm === (order.pmName || '')) return;
    setSaving(true);
    try {
      const saved = await biddingApi.assignOrder(order.id, pm, currentUser.name);
      let message = `${order.projectId} is unassigned and back in the queue.`;
      if (pm && order.pmName) {
        message = `${order.projectId} reassigned from ${order.pmName} to ${pm}.`;
      } else if (pm) {
        const firstTime = !order.firstAssignedAt && Number.isFinite(saved.assignDurationMs);
        message = `${order.projectId} assigned to ${pm}.${firstTime ? ` Time to assign: ${durationLabel(saved.assignDurationMs)}.` : ''}`;
      }
      if (pm) message += ` An email with the order details goes to ${pmEmail(pm)}.`;
      toast('success', message, { timeout: 6000 });
      onChanged(saved);
    } catch (err) {
      toast('error', `Could not update the assignment: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`dx-status-cell ${className}`}>
      <select
        id={id}
        className="form-control form-control-sm dx-status-select"
        value={order.pmName || UNASSIGNED}
        onChange={change}
        disabled={saving}
        aria-label={`PM for ${order.projectId}`}
      >
        <option value={UNASSIGNED}>Unassigned</option>
        {PM_NAMES.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      {saving ? <span className="spinner-border spinner-border-sm text-secondary dx-status-spinner" role="status" /> : null}
    </div>
  );
}

/**
 * Project step of an order: once a PM has it, "Create Project" opens Surveys > Create Survey prefilled from the
 * order (Project ID, PM, client, IR, LOI, CPI, currency and markets, all editable). An order has one project:
 * once it is created the button turns into a grey, disabled "Project Created", next to the link to the project.
 * The project is stored on the order, so this holds after a refresh and wherever the order is shown.
 * An order whose bid was marked Bid Lost / Rejected / Passed gets no project: a grey, disabled "Bid Closed" instead.
 */
export function ProjectAction({ order }) {
  if (order.project) {
    return (
      <>
        <button
          type="button"
          className="btn btn-sm dx-ord-project-btn dx-ord-project-done"
          disabled
          aria-disabled="true"
          title={`Project ${order.project.projectId} was already created from this order`}
        >
          Project Created
        </button>
        <Link to={surveyPath(order.project.surveyId, 'overview')} className="dx-ord-project-link" title={`Open project ${order.project.projectName}`}>
          <Icon name="assignment" size={14} />
          {order.project.projectId}
        </Link>
      </>
    );
  }
  if (order.bidClosed) {
    return (
      <button
        type="button"
        className="btn btn-sm dx-ord-project-btn dx-ord-project-done"
        disabled
        aria-disabled="true"
        title={`Bid ${order.bidCode} is Bid Lost / Rejected / Passed, so no project can be created from this order`}
      >
        Bid Closed
      </button>
    );
  }
  if (order.closure) {
    return (
      <button type="button" className="btn btn-sm dx-ord-project-btn dx-ord-project-done" disabled aria-disabled="true" title="The project was closed at its final value">
        Closed
      </button>
    );
  }
  if (!order.pmName) return null;
  return (
    <Link
      to={createSurveyPath({ fromOrder: order.projectId })}
      className="btn btn-outline-primary btn-sm dx-ord-project-btn"
      title={`Create the survey project for ${order.projectId}, prefilled from the order`}
    >
      Create Project
    </Link>
  );
}
