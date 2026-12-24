// After the order (points 2, 3, 8, 14, 15 of the client feedback): the PM changes specs directly (devices, special
// requirements, sample size) with an option to involve Sales; N revisions after commissioning go for approval and
// update the order value; the project is closed at its final value, and a mismatch with the approved value is
// flagged; documents (the client's from the bid emails, and added ones) are kept on the order. Everything is
// recorded under the same DXQ / DXD reference on the bid and the order. Used by the Orders module and the bid's
// Project tab.
import { useRef, useState } from 'react';
import Icon from '../../components/Icons';
import { Check } from '../../components/ui/FormBits';
import Modal from '../../components/ui/Modal';
import { ButtonSpinner } from '../../components/ui/States';
import { useApp } from '../../context/AppContext';
import { countryName } from '../../data/constants';
import { ROLES, canApproveOrders, isManager } from '../../data/users';
import { uuid } from '../../utils/ids';
import { formatDateTime, formatLogWhen } from '../../utils/format';
import { biddingApi } from '../api/biddingApi';
import { downloadDocument, saveFile } from '../api/fileStore';
import {
  ALL_DEVICES,
  DEVICE_OPTIONS,
  DOCUMENT_ACCEPT,
  DOCUMENT_TYPES,
  MAX_DOCUMENT_BYTES,
  ORDER_APPROVERS,
  SPECIAL_REQUIREMENTS,
  isDeviceAgnostic,
  normalizeDevices,
  normalizeSpecial,
} from '../constants';
import { formatBytes, formatMoney, signedMoney } from '../format';
import { changeText, mismatchLabel, valueWithN } from '../orderChanges';

const SOURCE_LABEL = { client: 'From the client', sales: 'Sales', pm: 'PM' };
const lineName = (l, multi) => `${countryName(l.code)}${multi && l.group ? ` · ${l.group}` : ''}`;
const isConflict = (err) => err?.code === 'conflict';

// ---------- spec change history ----------

/** The change history of an order: what changed, by whom and when, and the PM's requests to Sales. */
export function OrderChangeLog({ order, onChanged, canAnswer = false }) {
  const changes = (order.changes || []).slice().sort((a, b) => (a.at < b.at ? 1 : -1));
  if (!changes.length) return <p className="small text-muted mb-0">No changes since the order was raised.</p>;
  return (
    <ul className="list-unstyled mb-0 dx-change-log">
      {changes.map((c) => (
        <li key={c.id} className="dx-change">
          <div className="d-flex justify-content-between flex-wrap">
            <strong className="small">
              {c.who} <span className="text-muted font-weight-normal">· {c.role || 'Team'}</span>
            </strong>
            <small className="text-muted" title={formatDateTime(c.at)}>
              {formatLogWhen(c.at)}
            </small>
          </div>
          {c.items.length ? (
            <ul className="small mb-1 pl-3">
              {c.items.map((it, i) => (
                <li key={i}>{changeText(it)}</li>
              ))}
            </ul>
          ) : null}
          {c.note ? <div className="small text-muted">“{c.note}”</div> : null}
          {c.salesRequest ? <SalesRequest order={order} change={c} onChanged={onChanged} canAnswer={canAnswer} /> : null}
        </li>
      ))}
    </ul>
  );
}

function SalesRequest({ order, change, onChanged, canAnswer }) {
  const { toast, currentUser } = useApp();
  const [reply, setReply] = useState('');
  const [saving, setSaving] = useState(false);
  const r = change.salesRequest;

  const answer = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await biddingApi.answerSalesRequest(order.id, change.id, { reply }, currentUser.name);
      toast('success', `Answer sent to ${change.who}.`);
      setReply('');
      onChanged?.(saved);
    } catch (err) {
      toast('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`dx-sales-request ${r.status === 'open' ? 'dx-sales-request-open' : ''}`}>
      <div className="small">
        <Icon name="mail" size={13} className="mr-1" />
        <strong>Sales input {r.status === 'open' ? 'requested' : 'given'}:</strong> {r.message}
      </div>
      {r.status === 'resolved' ? (
        <div className="small mt-1">
          <strong>{r.repliedBy}:</strong> {r.reply} <span className="text-muted">· {formatLogWhen(r.repliedAt)}</span>
        </div>
      ) : canAnswer ? (
        <form className="d-flex mt-1" onSubmit={answer}>
          <input
            className="form-control form-control-sm mr-2"
            placeholder="Your answer for the PM"
            aria-label="Answer for the PM"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            disabled={saving}
          />
          <button type="submit" className="btn btn-primary btn-sm text-nowrap" disabled={saving || !reply.trim()}>
            {saving ? <ButtonSpinner /> : null}
            Answer
          </button>
        </form>
      ) : (
        <div className="small text-muted mt-1">Waiting for the Sales owner.</div>
      )}
    </div>
  );
}

// ---------- the PM's spec change form ----------

/**
 * Change the order's specs directly (no need to go through Sales): device criteria, special requirements (FC / ET),
 * and the sample size of each market (a new N changes the order value, so it goes for approval). Additional markets
 * are added under "Additional countries". `involveSales` asks the Sales owner for input.
 */
export function OrderChangeModal({ order, onClose, onSaved }) {
  const { toast, currentUser } = useApp();
  const lines = order.lines || [];
  const multi = new Set(lines.map((l) => l.groupId)).size > 1;
  const [devices, setDevices] = useState(order.devices || [...ALL_DEVICES]);
  const [special, setSpecial] = useState(order.special || []);
  const [specialOther, setSpecialOther] = useState(order.specialOther || '');
  const [n, setN] = useState(() => Object.fromEntries(lines.map((l) => [l.key, Number.isFinite(l.n) ? String(l.n) : ''])));
  const [approver, setApprover] = useState('');
  const [note, setNote] = useState('');
  const [involveSales, setInvolveSales] = useState(false);
  const [salesMessage, setSalesMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const changedN = Object.fromEntries(lines.filter((l) => String(l.n) !== String(n[l.key]).trim() && String(n[l.key]).trim() !== '').map((l) => [l.key, Number(n[l.key])]));
  const sizeChanged = Object.keys(changedN).length > 0;
  const preview = sizeChanged ? valueWithN(order, changedN).value : null;
  const owner = order.bidAssignedTo || order.bidOwner || 'the Sales owner';

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await biddingApi.changeOrderSpecs(
        order.id,
        { devices, special, specialOther, n: changedN, approver, note, involveSales, salesMessage, baseRev: order.rev },
        currentUser.name,
      );
      toast('success', `${order.projectId} updated. ${owner} was notified${sizeChanged ? '; the new N is waiting for approval' : ''}.`);
      onSaved(saved);
    } catch (err) {
      setError(isConflict(err) ? `${err.message}` : err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      show
      size="lg"
      onClose={saving ? undefined : onClose}
      closeOnBackdrop={!saving}
      title={`Change specs: ${order.projectId} (${order.bidCode})`}
      footer={
        <>
          <button type="button" className="btn btn-light" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || (sizeChanged && !approver)}>
            {saving ? <ButtonSpinner /> : null}
            Save Changes
          </button>
        </>
      }
    >
      <p className="small text-muted">
        Changes are applied to the order directly and recorded under {order.bidCode} / {order.projectId} on both the bid and the order, with who made them.{' '}
        {owner} is notified. To add a country, use <strong>Additional countries</strong>.
      </p>
      <fieldset disabled={saving}>
        <span className="dx-mini-label d-block">Device criteria</span>
        <div className="dx-bid-checks mb-3" role="group" aria-label="Device criteria">
          <Check id="oc-device-all" label="Device Agnostic" checked={isDeviceAgnostic(devices)} onChange={(on) => setDevices(on ? [...ALL_DEVICES] : [])} />
          {DEVICE_OPTIONS.map((d) => (
            <Check
              key={d.value}
              id={`oc-device-${d.value}`}
              label={d.label}
              checked={devices.includes(d.value)}
              onChange={(on) => setDevices(normalizeDevices(on ? [...devices, d.value] : devices.filter((v) => v !== d.value)))}
            />
          ))}
        </div>
        <span className="dx-mini-label d-block">Special requirements (SR)</span>
        <div className="dx-bid-checks mb-3" role="group" aria-label="Special requirements">
          {SPECIAL_REQUIREMENTS.map((r) => (
            <Check
              key={r.value}
              id={`oc-sr-${r.value}`}
              label={r.label}
              checked={special.includes(r.value)}
              onChange={(on) => setSpecial(normalizeSpecial(on ? [...special, r.value] : special.filter((v) => v !== r.value)))}
            />
          ))}
          <input
            className="form-control form-control-sm dx-sr-other"
            placeholder="Other (optional)"
            aria-label="Other special requirement"
            value={specialOther}
            onChange={(e) => setSpecialOther(e.target.value)}
          />
        </div>
        <span className="dx-mini-label d-block">Sample size</span>
        <div className="table-responsive">
          <table className="table table-sm table-bordered mb-2 dx-oc-table">
            <thead>
              <tr>
                <th scope="col">Market</th>
                <th scope="col">Current N</th>
                <th scope="col">New N</th>
                <th scope="col">CPI ({order.currency})</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key}>
                  <td>{lineName(l, multi)}</td>
                  <td>{Number.isFinite(l.n) ? l.n.toLocaleString('en-US') : '—'}</td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      className="form-control form-control-sm"
                      value={n[l.key]}
                      onChange={(e) => setN({ ...n, [l.key]: e.target.value })}
                      aria-label={`New N for ${lineName(l, multi)}`}
                    />
                  </td>
                  <td>{Number.isFinite(l.cpi) ? formatMoney(l.cpi, order.currency) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {sizeChanged ? (
          <div className="alert alert-warning small py-2">
            New order value <strong>{formatMoney(preview, order.currency)}</strong> ({signedMoney(preview - order.total, order.currency)}). A change of N changes
            the order value, so it is sent for approval and applied once approved.
            <div className="d-flex align-items-center mt-2">
              <label htmlFor="oc-approver" className="mb-0 mr-2">
                Approver
              </label>
              <select id="oc-approver" className="form-control form-control-sm w-auto" value={approver} onChange={(e) => setApprover(e.target.value)}>
                <option value="">Choose…</option>
                {ORDER_APPROVERS.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </div>
          </div>
        ) : null}
        <div className="form-group">
          <label htmlFor="oc-note" className="dx-mini-label">
            What changed and why <span className="text-muted">(optional)</span>
          </label>
          <input id="oc-note" className="form-control form-control-sm" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <Check id="oc-sales" label={`Involve Sales: ask ${owner} for input`} checked={involveSales} onChange={setInvolveSales} />
        {involveSales ? (
          <textarea
            className="form-control form-control-sm mt-2"
            rows={2}
            placeholder="What do you need from Sales? e.g. confirm the CPI holds for mobile completes"
            aria-label="Message for Sales"
            value={salesMessage}
            onChange={(e) => setSalesMessage(e.target.value)}
          />
        ) : null}
      </fieldset>
      {error ? (
        <div className="alert alert-danger small mt-3 mb-0" role="alert">
          {error}
        </div>
      ) : null}
    </Modal>
  );
}

// ---------- N revisions after commissioning ----------

/** Approval request to revise the order's N from the final allocation; the value changes once approved. */
export function RevisionModal({ order, onClose, onSaved }) {
  const { toast, currentUser } = useApp();
  const lines = order.lines || [];
  const multi = new Set(lines.map((l) => l.groupId)).size > 1;
  const [n, setN] = useState(() => Object.fromEntries(lines.map((l) => [l.key, Number.isFinite(l.n) ? String(l.n) : ''])));
  const [reason, setReason] = useState('');
  const [approver, setApprover] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const changed = Object.fromEntries(lines.filter((l) => String(n[l.key]).trim() !== '' && Number(n[l.key]) !== l.n).map((l) => [l.key, Number(n[l.key])]));
  const value = valueWithN(order, changed).value;

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await biddingApi.requestOrderRevision(order.id, { n: changed, reason, approver, baseRev: order.rev }, currentUser.name);
      toast('success', `N revision of ${order.projectId} sent to ${approver} for approval.`);
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      show
      onClose={saving ? undefined : onClose}
      closeOnBackdrop={!saving}
      title={`Revise N: ${order.projectId}`}
      footer={
        <>
          <button type="button" className="btn btn-light" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !Object.keys(changed).length || !reason.trim() || !approver}>
            {saving ? <ButtonSpinner /> : null}
            Send for Approval
          </button>
        </>
      }
    >
      <p className="small text-muted">
        After commissioning, set the N of the final allocation. The order value is updated once a Manager / TL records the approval.
      </p>
      <table className="table table-sm table-bordered dx-oc-table">
        <thead>
          <tr>
            <th scope="col">Market</th>
            <th scope="col">Current N</th>
            <th scope="col">Final allocation N</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.key}>
              <td>{lineName(l, multi)}</td>
              <td>{Number.isFinite(l.n) ? l.n.toLocaleString('en-US') : '—'}</td>
              <td>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="form-control form-control-sm"
                  value={n[l.key]}
                  onChange={(e) => setN({ ...n, [l.key]: e.target.value })}
                  aria-label={`Final N for ${lineName(l, multi)}`}
                  disabled={saving}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="small mb-3">
        Order value: {formatMoney(order.total, order.currency)} → <strong>{formatMoney(value, order.currency)}</strong>
        {Object.keys(changed).length ? ` (${signedMoney(value - order.total, order.currency)})` : ''}
      </div>
      <div className="form-group">
        <label htmlFor="rv-reason" className="dx-mini-label">
          Reason
        </label>
        <input
          id="rv-reason"
          className="form-control form-control-sm"
          placeholder="e.g. Final allocation from the client"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={saving}
        />
      </div>
      <div className="form-group mb-0">
        <label htmlFor="rv-approver" className="dx-mini-label">
          Approver
        </label>
        <select id="rv-approver" className="form-control form-control-sm" value={approver} onChange={(e) => setApprover(e.target.value)} disabled={saving}>
          <option value="">Choose…</option>
          {ORDER_APPROVERS.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>
      {error ? <div className="alert alert-danger small mt-3 mb-0">{error}</div> : null}
    </Modal>
  );
}

/** The order's N revisions: the one waiting for a decision (approve / reject / withdraw) and the earlier ones. */
export function RevisionList({ order, onChanged }) {
  const { toast, confirm, currentUser } = useApp();
  const [busy, setBusy] = useState('');
  const revisions = (order.revisions || []).slice().sort((a, b) => (a.at < b.at ? 1 : -1));
  if (!revisions.length) return <p className="small text-muted mb-0">No N revision requested.</p>;
  const money = (v) => formatMoney(v, order.currency);
  const canDecide = canApproveOrders(currentUser);

  const decide = async (r, approve) => {
    const ok = await confirm({
      title: approve ? 'Approve the N revision?' : 'Reject the N revision?',
      message: approve ? (
        <>
          The order value of {order.projectId} becomes <strong>{money(r.toValue)}</strong> (was {money(r.fromValue)}). Recorded as approved by {r.approver}.
        </>
      ) : (
        <>The order keeps its value of {money(order.total)}.</>
      ),
      confirmText: approve ? 'Approve' : 'Reject',
      variant: approve ? 'primary' : 'danger',
    });
    if (!ok) return;
    setBusy(r.id);
    try {
      const saved = await biddingApi.decideOrderRevision(order.id, r.id, { approve }, currentUser.name);
      toast('success', `N revision ${approve ? 'approved' : 'rejected'}.`);
      onChanged?.(saved);
    } catch (err) {
      toast('error', err.message);
    } finally {
      setBusy('');
    }
  };

  const withdraw = async (r) => {
    setBusy(r.id);
    try {
      onChanged?.(await biddingApi.withdrawOrderRevision(order.id, r.id, currentUser.name));
      toast('success', 'N revision withdrawn.');
    } catch (err) {
      toast('error', err.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <ul className="list-unstyled mb-0 dx-revisions">
      {revisions.map((r) => (
        <li key={r.id} className={`dx-revision dx-revision-${r.status}`}>
          <div className="d-flex justify-content-between flex-wrap">
            <span className="small">
              <span className={`badge ${r.status === 'pending' ? 'badge-warning' : r.status === 'approved' ? 'badge-success' : 'badge-secondary'} mr-1`}>
                {r.status === 'pending' ? 'Waiting for approval' : r.status[0].toUpperCase() + r.status.slice(1)}
              </span>
              <strong>
                {money(r.fromValue)} → {money(r.toValue)}
              </strong>{' '}
              ({signedMoney(r.toValue - r.fromValue, order.currency)})
            </span>
            <small className="text-muted">{formatLogWhen(r.at)}</small>
          </div>
          <div className="small">
            {r.lines.map((l) => `${countryName(l.code)} ${l.from} → ${l.to}`).join(', ')} · {r.reason} · requested by {r.who}, approver {r.approver}
            {r.decidedBy ? ` · ${r.status} ${r.status === 'withdrawn' ? 'by' : 'recorded by'} ${r.decidedBy}` : ''}
          </div>
          {r.status === 'pending' ? (
            <div className="mt-1">
              {canDecide ? (
                <>
                  <button type="button" className="btn btn-success btn-sm mr-1" onClick={() => decide(r, true)} disabled={Boolean(busy)}>
                    {busy === r.id ? <ButtonSpinner /> : null}
                    Approve
                  </button>
                  <button type="button" className="btn btn-outline-danger btn-sm mr-1" onClick={() => decide(r, false)} disabled={Boolean(busy)}>
                    Reject
                  </button>
                </>
              ) : (
                <small className="text-muted mr-2">A Manager / TL records the decision.</small>
              )}
              {r.who === currentUser.name || isManager(currentUser) ? (
                <button type="button" className="btn btn-light btn-sm" onClick={() => withdraw(r)} disabled={Boolean(busy)}>
                  Withdraw
                </button>
              ) : null}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

// ---------- project closure ----------

/** Closes the project at its final value; a value off the approved order value is flagged as a mismatch. */
export function CloseProjectModal({ order, onClose, onSaved }) {
  const { toast, currentUser } = useApp();
  const lines = order.lines || [];
  const multi = new Set(lines.map((l) => l.groupId)).size > 1;
  const [value, setValue] = useState(String(order.total ?? ''));
  const [achieved, setAchieved] = useState({});
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const amount = Number(value);
  const diff = Number.isFinite(amount) ? Math.round((amount - order.total) * 100) / 100 : 0;
  const mismatch = Number.isFinite(amount) && Math.abs(diff) >= 0.005;

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await biddingApi.closeOrderProject(order.id, { value: amount, achieved, note, baseRev: order.rev }, currentUser.name);
      toast(saved.closureCheck?.mismatch ? 'warning' : 'success', saved.closureCheck?.mismatch ? `Project closed with a value mismatch: ${mismatchLabel(saved.closureCheck, order.currency)}.` : 'Project closed at the approved order value.');
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      show
      onClose={saving ? undefined : onClose}
      closeOnBackdrop={!saving}
      title={`Close project: ${order.projectId}`}
      footer={
        <>
          <button type="button" className="btn btn-light" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !(amount >= 0) || value.trim() === ''}>
            {saving ? <ButtonSpinner /> : null}
            Close Project
          </button>
        </>
      }
    >
      <p className="small text-muted">Enter the project&rsquo;s closing value (what will be invoiced). It is compared with the approved order value.</p>
      <div className="form-group">
        <label htmlFor="cp-value" className="dx-mini-label">
          Closing value ({order.currency})
        </label>
        <input
          id="cp-value"
          type="number"
          min={0}
          step="0.01"
          className="form-control form-control-sm"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={saving}
        />
        <small className="d-block mt-1">
          Approved order value: <strong>{formatMoney(order.total, order.currency)}</strong>
          {mismatch ? (
            <span className="text-danger">
              {' '}
              · Mismatch {signedMoney(diff, order.currency)} ({order.total ? ((diff / order.total) * 100).toFixed(1) : '0.0'}%)
            </span>
          ) : (
            <span className="text-success"> · Matches</span>
          )}
        </small>
      </div>
      <span className="dx-mini-label d-block">
        Completes achieved <span className="text-muted">(optional)</span>
      </span>
      <table className="table table-sm table-bordered dx-oc-table">
        <tbody>
          {lines.map((l) => (
            <tr key={l.key}>
              <td>{lineName(l, multi)}</td>
              <td className="text-muted small">Ordered N {Number.isFinite(l.n) ? l.n.toLocaleString('en-US') : '—'}</td>
              <td>
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="form-control form-control-sm"
                  value={achieved[l.key] ?? ''}
                  onChange={(e) => setAchieved({ ...achieved, [l.key]: e.target.value })}
                  aria-label={`Completes achieved in ${lineName(l, multi)}`}
                  disabled={saving}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="form-group mb-0">
        <label htmlFor="cp-note" className="dx-mini-label">
          Note {mismatch ? <span className="text-danger">(say why the value differs)</span> : <span className="text-muted">(optional)</span>}
        </label>
        <input id="cp-note" className="form-control form-control-sm" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} disabled={saving} />
      </div>
      {error ? <div className="alert alert-danger small mt-3 mb-0">{error}</div> : null}
    </Modal>
  );
}

/** Order value vs project closing value, with the discrepancy highlighted. */
export function ClosureSummary({ order }) {
  const check = order.closureCheck;
  if (!check) return <p className="small text-muted mb-0">The project is not closed yet.</p>;
  return (
    <div className={`dx-closure ${check.mismatch ? 'dx-closure-mismatch' : 'dx-closure-ok'}`} role={check.mismatch ? 'alert' : undefined}>
      <div className="d-flex flex-wrap dx-closure-figures">
        <div>
          <span className="dx-mini-label d-block">Approved order value</span>
          <strong>{formatMoney(check.approved, order.currency)}</strong>
        </div>
        <div>
          <span className="dx-mini-label d-block">Closing value</span>
          <strong>{formatMoney(check.value, order.currency)}</strong>
        </div>
        <div>
          <span className="dx-mini-label d-block">Difference</span>
          <strong className={check.mismatch ? 'text-danger' : 'text-success'}>{check.mismatch ? `${signedMoney(check.diff, order.currency)} (${check.pct > 0 ? '+' : ''}${check.pct.toFixed(1)}%)` : 'None'}</strong>
        </div>
      </div>
      <div className="small mt-1">
        {check.mismatch ? <strong className="text-danger">Value mismatch. </strong> : null}
        Closed {formatDateTime(order.closure.at)} by {order.closure.who}
        {order.closure.note ? ` · “${order.closure.note}”` : ''}
      </div>
    </div>
  );
}

// ---------- documents ----------

const EXTENSIONS = DOCUMENT_ACCEPT.split(',');

/**
 * The order's documents: the client's files from the bid emails (sent with the order automatically), those attached
 * when it was raised, and those added later. Anyone on the order can add documents; added ones can be removed.
 */
export function OrderDocumentList({ order, onChanged, canAdd = true }) {
  const { toast, confirm, currentUser } = useApp();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const docs = order.documents || [];

  const open = async (doc) => {
    try {
      if (!(await downloadDocument(doc))) toast('error', `${doc.name} is not stored in this browser: it is on the client's email in the bid thread.`);
    } catch {
      toast('error', `${doc.name} could not be opened.`);
    }
  };

  const add = async (e) => {
    const picked = [...e.target.files];
    e.target.value = '';
    const ok = [];
    const rejected = [];
    picked.forEach((file) => {
      const ext = `.${file.name.split('.').pop().toLowerCase()}`;
      if (!EXTENSIONS.includes(ext)) rejected.push(`${file.name} (file type not supported)`);
      else if (file.size > MAX_DOCUMENT_BYTES) rejected.push(`${file.name} (over ${formatBytes(MAX_DOCUMENT_BYTES)})`);
      else ok.push({ id: uuid(), name: file.name, size: file.size, mime: file.type, type: guessType(file.name), file });
    });
    if (rejected.length) toast('warning', `Not added: ${rejected.join(', ')}.`, { timeout: 7000 });
    if (!ok.length) return;
    setBusy(true);
    try {
      await Promise.all(ok.map((d) => saveFile(d.id, d.file)));
      const saved = await biddingApi.addOrderDocuments(
        order.id,
        ok.map(({ file, ...d }) => d),
        currentUser.name,
      );
      toast('success', `${ok.length} document${ok.length === 1 ? '' : 's'} added to ${order.projectId}.`);
      onChanged?.(saved);
    } catch (err) {
      toast('error', `Not added: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d) => {
    const yes = await confirm({ title: 'Remove document?', message: `Remove ${d.name} from ${order.projectId}?`, confirmText: 'Remove', variant: 'danger' });
    if (!yes) return;
    setBusy(true);
    try {
      onChanged?.(await biddingApi.removeOrderDocument(order.id, d.id, currentUser.name));
    } catch (err) {
      toast('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {docs.length ? (
        <ul className="list-unstyled mb-2 dx-order-docs">
          {docs.map((d) => (
            <li key={d.id} className="d-flex align-items-center flex-wrap">
              <button type="button" className="btn btn-link btn-sm p-0 text-left" onClick={() => open(d)} title={`Download ${d.name}`}>
                <Icon name="download" size={14} className="mr-1" />
                {d.name}
              </button>
              <span className="text-muted small ml-1">
                {d.type} &middot; {formatBytes(d.size)}
              </span>
              <span className={`badge ml-2 dx-doc-source dx-doc-source-${d.source || 'sales'}`}>
                {SOURCE_LABEL[d.source] || 'Sales'}
                {d.source === 'client' && d.from ? `: ${d.from}` : d.addedBy ? `: ${d.addedBy}` : ''}
              </span>
              {canAdd && d.source !== 'client' && d.source ? (
                <button type="button" className="close ml-2 dx-doc-remove" onClick={() => remove(d)} disabled={busy} aria-label={`Remove ${d.name}`}>
                  <span aria-hidden="true">&times;</span>
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="small text-muted mb-2">No documents yet.</p>
      )}
      {canAdd ? (
        <>
          <input ref={input} type="file" multiple hidden accept={DOCUMENT_ACCEPT} onChange={add} aria-label="Add documents" />
          <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => input.current.click()} disabled={busy}>
            {busy ? <ButtonSpinner /> : <Icon name="attachFile" size={15} className="mr-1" />}
            Add documents
          </button>
        </>
      ) : null}
    </div>
  );
}

const guessType = (name) => {
  if (/screen/i.test(name)) return 'Screener';
  if (/question|\bqre\b/i.test(name)) return 'Questionnaire';
  if (/brief|rfq|proposal/i.test(name)) return 'Project Brief';
  return DOCUMENT_TYPES.includes('Other') ? 'Other' : DOCUMENT_TYPES[0];
};

/**
 * The post-order section of an order: documents, spec changes (with the Change Specs form), N revisions, project
 * closure and the buttons for them. Who may do what: everyone on the order changes specs and adds documents; the PM /
 * a Manager / TL closes the project; Sales answers the PM's requests.
 */
export function OrderAfterSale({ order, onChanged, showDocuments = true }) {
  const { currentUser } = useApp();
  const [modal, setModal] = useState('');
  const closedBid = order.bidClosed;
  const closed = Boolean(order.closure);
  const canClose = currentUser.role !== ROLES.SALES && Boolean(order.pmName);
  const done = (saved) => {
    setModal('');
    onChanged?.(saved);
  };

  return (
    <div className="dx-after-sale">
      {showDocuments ? (
        <>
          <h6 className="dx-section-title mt-3">Documents</h6>
          <OrderDocumentList order={order} onChanged={onChanged} />
        </>
      ) : null}

      <div className="d-flex align-items-center justify-content-between flex-wrap mt-3 mb-2">
        <h6 className="dx-section-title mb-0">
          Change requests &amp; history{' '}
          {order.openRequests ? <span className="badge badge-warning ml-1">{order.openRequests} waiting for Sales</span> : null}
        </h6>
        {!closedBid && !closed ? (
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setModal('change')}>
            Change Specs
          </button>
        ) : null}
      </div>
      <OrderChangeLog order={order} onChanged={onChanged} canAnswer={currentUser.role !== ROLES.PM} />

      <div className="d-flex align-items-center justify-content-between flex-wrap mt-3 mb-2">
        <h6 className="dx-section-title mb-0">
          Order value revisions{' '}
          {order.pendingRevision ? <span className="badge badge-warning ml-1">Approval pending</span> : null}
        </h6>
        {!closedBid && !closed && !order.pendingRevision ? (
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setModal('revision')}>
            Request N Revision
          </button>
        ) : null}
      </div>
      <div className="small mb-2">
        Raised at <strong>{formatMoney(order.originalTotal, order.currency)}</strong>
        {Math.abs((order.originalTotal || 0) - (order.total || 0)) >= 0.005 ? (
          <>
            {' '}
            · now <strong>{formatMoney(order.total, order.currency)}</strong> after approved revisions
          </>
        ) : null}
      </div>
      <RevisionList order={order} onChanged={onChanged} />

      <div className="d-flex align-items-center justify-content-between flex-wrap mt-3 mb-2">
        <h6 className="dx-section-title mb-0">Project closure</h6>
        {!closed && canClose && !closedBid ? (
          <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setModal('close')}>
            Close Project
          </button>
        ) : null}
      </div>
      <ClosureSummary order={order} />

      {modal === 'change' ? <OrderChangeModal order={order} onClose={() => setModal('')} onSaved={done} /> : null}
      {modal === 'revision' ? <RevisionModal order={order} onClose={() => setModal('')} onSaved={done} /> : null}
      {modal === 'close' ? <CloseProjectModal order={order} onClose={() => setModal('')} onSaved={done} /> : null}
    </div>
  );
}
