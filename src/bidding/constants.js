// Reference data for the Bidding module. Labels and lists live here so they can be renamed in one place.

// Shared sales inbox that bid emails arrive in (and replies go out from).
export const BIDS_INBOX = 'xing@dataxing.com';
export const BIDS_INBOX_NAME = 'DataXing Sales';
// Copied on every email sent from Bidding (quotes, replies, forwards). Shown as a locked CC chip.
export const DEFAULT_SALES_CC = 'sales@dataxing.com';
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

// Order types (methodology) offered when raising an order. `code` is stored on the order.
// "Others" asks for the methodology details in a text box.
export const ORDER_TYPE_OTHERS = 'OTHERS';
export const ORDER_TYPES = [
  { code: 'SO', label: 'SO' },
  { code: 'SP/DP', label: 'SP/DP' },
  { code: 'QUAL', label: 'QUAL' },
  { code: ORDER_TYPE_OTHERS, label: 'Others' },
];

// Device compatibility of the survey, chosen on the Specs tab. `quote` is the line the quote email shows.
export const DEVICE_OPTIONS = [
  { value: 'agnostic', label: 'Device Agnostic', quote: 'Survey to be device agnostic' },
  { value: 'desktop', label: 'Laptop/Desktop', quote: 'Survey to be Laptop/Desktop only' },
  { value: 'tablet', label: 'Tablet', quote: 'Survey to be Tablet only' },
  { value: 'mobile', label: 'Mobile', quote: 'Survey to be Mobile only' },
];
export const DEFAULT_DEVICE = 'agnostic';
export const deviceOption = (value) => DEVICE_OPTIONS.find((d) => d.value === value) || DEVICE_OPTIONS[0];

// Orders below this value (USD) need approval before they can be raised.
export const MIN_ORDER_VALUE_USD = 150;
// Who can approve an order below the minimum. Rename to the real approvers; a backend should only let them approve.
export const ORDER_APPROVERS = ['Sales Head', 'Operations Head'];

export const MAX_TARGET_GROUPS = 10;
// Extra rows a user can add to the Specs matrix with "Add Row" (discounts, fees, notes...).
export const MAX_CUSTOM_ROWS = 10;
// Additional services (programming, hosting, data processing...) quoted below the sample cost.
export const MAX_SERVICES = 10;

// Response target for a bid email, in hours. Drives the turnaround indicator on the Bids Q.
export const BID_TAT_HOURS = 24;

// Orders module: target time for a new order to get a PM, in minutes. Drives the waiting / time-to-assign
// indicator (amber past half the target, red past it).
export const ORDER_ASSIGN_TARGET_MINUTES = 60;

// Bid IDs look like "DXQ-48213": the DXQ- prefix and a random number that no other bid uses.
export const BID_CODE_PREFIX = 'DXQ-';
export const BID_CODE_DIGITS = 5;
