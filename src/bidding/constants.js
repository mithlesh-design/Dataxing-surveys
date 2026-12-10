// Reference data for the Bidding module. Labels and lists live here so they can be renamed in one place.

// Shared sales inbox that bid emails arrive in (and replies go out from).
export const BIDS_INBOX = 'xing@dataxing.com';
export const BIDS_INBOX_NAME = 'DataXing Sales';
// Raised orders are routed to the PM team inbox.
export const PM_INBOX = 'PM@dataxing.com';

export const BID_STATUS = {
  IN_PROGRESS: 'Bid In Progress',
  SUBMITTED: 'Bid Submitted',
  ORDERED: 'Ordered',
  LOST: 'Bid Lost',
  REJECTED: 'Bid Rejected',
};
export const BID_STATUSES = Object.values(BID_STATUS);

// Statuses that need a reason, with the quick picks offered when one is selected.
export const STATUS_REASONS = {
  [BID_STATUS.LOST]: ['Lower CPI', 'Timeline not met', 'Client cancelled', 'No response from client'],
  [BID_STATUS.REJECTED]: ['Niche Target', 'Low incidence', 'Market not covered', 'LOI too long'],
};
export const needsReason = (status) => Boolean(STATUS_REASONS[status]);

export const STATUS_BADGE = {
  [BID_STATUS.IN_PROGRESS]: 'badge-warning',
  [BID_STATUS.SUBMITTED]: 'badge-info',
  [BID_STATUS.ORDERED]: 'badge-success',
  [BID_STATUS.LOST]: 'badge-secondary',
  [BID_STATUS.REJECTED]: 'badge-danger',
};

// Quick filter pills above the Bids Q table.
export const BID_STAGES = [
  { value: '', label: 'All Bids', statuses: null },
  { value: 'progress', label: 'In Progress', statuses: [BID_STATUS.IN_PROGRESS] },
  { value: 'submitted', label: 'Submitted', statuses: [BID_STATUS.SUBMITTED] },
  { value: 'ordered', label: 'Ordered', statuses: [BID_STATUS.ORDERED] },
  { value: 'closed', label: 'Lost / Rejected', statuses: [BID_STATUS.LOST, BID_STATUS.REJECTED] },
];

// Sales team members a bid can be assigned to. An empty assignee is shown as UNASSIGNED.
export const BID_OWNERS = ['Vishal', 'Gagan'];
export const UNASSIGNED = 'Unassigned';

export const SEGMENTS = ['B2B', 'B2C', 'Other'];

// Order types on the Project tab. `code` is stored on the order; rename `label` here once the names are final.
export const ORDER_TYPES = [
  { code: 'B', label: 'B' },
  { code: 'O', label: 'O' },
];

// Markets offered for a target group in the Specs matrix.
export const SPEC_MARKETS = ['US', 'UK', 'CA', 'IN', 'AU', 'DE', 'FR', 'JP', 'SG', 'MY', 'PH', 'AE'];

export const MAX_TARGET_GROUPS = 10;

// Response target for a bid email, in hours. Drives the turnaround indicator on the Bids Q.
export const BID_TAT_HOURS = 24;

// Bid IDs look like "18 DXD 12345": day of the month the email arrived, the DXD tag, then a running number.
export const BID_CODE_TAG = 'DXD';
export const FIRST_BID_NUMBER = 12345;
