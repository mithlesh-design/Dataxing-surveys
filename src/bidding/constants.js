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
  // One status for every bid that will not go ahead: lost to another vendor, rejected or passed on. It stops the
  // bid's workflow: Specs, Project, orders and projects are closed; the Bid Email tab and the history stay.
  CLOSED: 'Bid Lost / Rejected / Passed',
};
export const BID_STATUSES = Object.values(BID_STATUS);
// Statuses of bids saved before Bid Lost and Bid Rejected became BID_STATUS.CLOSED; they are read as CLOSED.
export const LEGACY_CLOSED_STATUSES = ['Bid Lost', 'Bid Rejected'];
export const isClosedBid = (bid) => Boolean(bid) && bid.status === BID_STATUS.CLOSED;
export const CLOSED_LOCKED = `This bid is ${BID_STATUS.CLOSED}, so its workflow has stopped. Change its status to continue.`;

// Statuses that need a reason, with the quick picks offered when one is selected (in groups, for the picker).
// Lost: the client went elsewhere or dropped the study. Passed / Rejected: we decline it; these are the reasons of
// the standard Lost / Pass email (Template_DX), each with the words that complete "...due to <phrase>". Users can
// edit the pass reasons and their phrases on Bidding > Templates; "Custom" (Other…) takes any reason.
export const LOST_REASONS = ['Lower CPI', 'Timeline not met', 'Client cancelled', 'No response from client'];
export const PASS_REASONS = [
  { label: 'Required Methodology', phrase: 'the required methodology' },
  { label: 'Market/Audience Group', phrase: 'the requested market / audience group' },
  { label: 'High LOI / Low IR', phrase: 'the high LOI and low IR' },
  { label: 'High Open Ends', phrase: 'the high number of open-ended questions' },
  { label: 'Low Allocation', phrase: 'the low allocation' },
];
export const LOST_GROUP = 'Lost';
export const PASS_GROUP = 'Passed / Rejected';
export const CLOSED_REASON_GROUPS = [
  { label: LOST_GROUP, reasons: LOST_REASONS },
  { label: PASS_GROUP, reasons: PASS_REASONS.map((r) => r.label) },
];
// Why a closed bid is reopened (Reopen Bid): the client came back with revised targeting or specs.
export const REOPEN_REASONS = ['Client revised the targeting criteria', 'Client revised the specifications', 'Client asked to re-quote'];
export const STATUS_REASONS = {
  [BID_STATUS.CLOSED]: CLOSED_REASON_GROUPS.flatMap((g) => g.reasons),
};
export const needsReason = (status) => Boolean(STATUS_REASONS[status]);

export const STATUS_BADGE = {
  [BID_STATUS.IN_PROGRESS]: 'badge-warning',
  [BID_STATUS.SUBMITTED]: 'badge-info',
  [BID_STATUS.ORDERED]: 'badge-success',
  [BID_STATUS.CLOSED]: 'badge-secondary',
};

// Quick filter pills above the Bids Q table.
export const BID_STAGES = [
  { value: '', label: 'All Bids', statuses: null },
  { value: 'progress', label: 'In Progress', statuses: [BID_STATUS.IN_PROGRESS] },
  { value: 'submitted', label: 'Submitted', statuses: [BID_STATUS.SUBMITTED] },
  { value: 'ordered', label: 'Ordered', statuses: [BID_STATUS.ORDERED] },
  { value: 'closed', label: 'Lost / Rejected / Passed', statuses: [BID_STATUS.CLOSED] },
];

// Sales team members a bid can be assigned to. An empty assignee is shown as UNASSIGNED.
export const BID_OWNERS = ['Vishal', 'Gagan'];
export const UNASSIGNED = 'Unassigned';
// A bid must be assigned before anything else is done with it (specs, emails, status, orders).
export const ASSIGN_FIRST = 'Assign this bid to a team member first: a bid must be assigned before any further action.';

// Audience segments. A target group has one or several (B2B, B2C or both); a bid has those of its groups.
export const SEGMENTS = ['B2B', 'B2C', 'Other'];
export const DEFAULT_SEGMENTS = ['B2C'];
// The known segments of `list`, once each, in SEGMENTS order.
export const normalizeSegments = (list) => SEGMENTS.filter((s) => (list || []).includes(s));
export const segmentLabel = (list) => normalizeSegments(list).join(' + ');

// Methodology options offered when raising an order. `code` is stored on the order (as orderType).
// "Others" asks for the methodology in a text box.
export const ORDER_TYPE_OTHERS = 'OTHERS';
export const ORDER_TYPES = [
  { code: 'SAMPLE_ONLY', label: 'Sample Only' },
  { code: 'SURVEY_PROGRAMMING', label: 'Survey Programming' },
  { code: 'DATA_PROCESSING', label: 'Data Processing' },
  { code: 'FULL_SERVICE', label: 'Full Service' },
  { code: 'OFFLINE', label: 'Offline' },
  { code: ORDER_TYPE_OTHERS, label: 'Others' },
];
// Study Type of a bid: chosen before its specifications are worked on (and editable later). It is the same list as
// the order methodology, which starts from it when the order is raised.
export const STUDY_TYPES = ORDER_TYPES;
export const STUDY_TYPE_FIRST = 'Select the Study Type before working on the specifications.';
export const studyTypeLabel = (code, other = '') => {
  const type = STUDY_TYPES.find((t) => t.code === code);
  if (!type) return '';
  const details = String(other || '').trim();
  return type.code === ORDER_TYPE_OTHERS && details ? `${type.label}: ${details}` : type.label;
};

// Bids are priced in USD; an order can be raised in another currency. "Others" asks for it in a text box.
export const BASE_CURRENCY = 'USD';
export const CURRENCY_OTHERS = 'OTHERS';
export const ORDER_CURRENCIES = [
  { code: BASE_CURRENCY, label: 'USD ($)' },
  { code: 'INR', label: 'INR (₹)' },
  { code: 'GBP', label: 'GBP (£)' },
  { code: 'EUR', label: 'EUR (€)' },
  { code: CURRENCY_OTHERS, label: 'Others' },
];
export const CURRENCY_SYMBOLS = { USD: '$', INR: '₹', GBP: '£', EUR: '€' };

// Supporting documents attached when raising an order. The files themselves are kept by api/fileStore.js.
export const DOCUMENT_TYPES = ['Screener', 'Questionnaire', 'Project Brief', 'Other'];
export const DOCUMENT_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.zip,.png,.jpg,.jpeg';
export const MAX_DOCUMENTS = 10;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

// Devices the survey must work on, ticked on the Specs tab (one or more). Every device ticked = device agnostic.
export const DEVICE_OPTIONS = [
  { value: 'desktop', label: 'Laptop/Desktop' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'mobile', label: 'Mobile' },
];
export const ALL_DEVICES = DEVICE_OPTIONS.map((d) => d.value);
export const normalizeDevices = (list) => ALL_DEVICES.filter((d) => (list || []).includes(d));
export const isDeviceAgnostic = (list) => normalizeDevices(list).length === ALL_DEVICES.length;
const deviceNames = (list) => DEVICE_OPTIONS.filter((d) => (list || []).includes(d.value)).map((d) => d.label);
export const devicesLabel = (list) => (isDeviceAgnostic(list) ? 'Device Agnostic' : deviceNames(list).join(', '));
// The device line of the quote email.
export const devicesQuote = (list) => {
  const names = deviceNames(list);
  return isDeviceAgnostic(list) || !names.length ? 'Survey to be device agnostic' : `Survey to be ${names.join(' and ')} only`;
};

// Special requirements (SR) of a study, ticked on the Specs tab next to Device Compatibility and changeable by the PM
// after the order. "Other" is free text. Shown in the quote notes, the order and the new-order mail ("SR").
export const SPECIAL_REQUIREMENTS = [
  { value: 'fc', label: 'Facial Coding (FC)', short: 'FC' },
  { value: 'et', label: 'Eye Tracking (ET)', short: 'ET' },
];
export const normalizeSpecial = (list) => SPECIAL_REQUIREMENTS.map((r) => r.value).filter((v) => (list || []).includes(v));
// "Facial Coding (FC), Eye Tracking (ET), Webcam recording", or '' when there is none.
export const specialLabel = (list, other = '') =>
  [...SPECIAL_REQUIREMENTS.filter((r) => (list || []).includes(r.value)).map((r) => r.label), String(other || '').trim()].filter(Boolean).join(', ');

// Follow-up tracker: a submitted quote with no client feedback is due a follow-up this many days after the last
// contact (the quote or the previous follow-up).
export const FOLLOW_UP_AFTER_DAYS = 2;

// Orders below this value (USD, or its equivalent) need approval before they can be raised.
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

// How often the app checks the sales inbox for client replies (they pop up in the app), in seconds.
export const REPLY_CHECK_SECONDS = 15;

// Orders module: target time for a new order to get a PM, in minutes. Drives the waiting / time-to-assign
// indicator (amber past half the target, red past it).
export const ORDER_ASSIGN_TARGET_MINUTES = 60;

// Bid IDs look like "DXQ-48213": the DXQ- prefix and a random number that no other bid uses.
export const BID_CODE_PREFIX = 'DXQ-';
export const BID_CODE_DIGITS = 5;
