import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icons';
import { PM_NAMES } from '../../data/constants';
import { useApp } from '../../context/AppContext';
import { formatDateTime } from '../../utils/format';
import { biddingApi } from '../../bidding/api/biddingApi';
import { UNASSIGNED } from '../../bidding/constants';
import { ASSIGN_TARGET_LABEL, ORDER_STATUS_BADGE, assignmentTime, durationLabel } from '../../bidding/orders';
import { createSurveyPath, surveyPath } from '../../utils/routes';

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
      toast('success', message);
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
 * order (Project ID, PM, client, IR, LOI, CPI, currency and markets, all editable). After that it links to the
 * project.
 */
export function ProjectAction({ order, block = false }) {
  if (order.project) {
    return (
      <Link
        to={surveyPath(order.project.surveyId, 'overview')}
        className={`dx-ord-project-link ${block ? 'd-inline-flex' : ''}`}
        title={`Open project ${order.project.projectName}`}
      >
        <Icon name="assignment" size={14} />
        {order.project.projectId}
      </Link>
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
