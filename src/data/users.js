// Who is using the app and what they may change. There is no login yet: the profile menu switches between these
// demo users. With a real backend, take the user (and role) from the session and enforce the same rules on the
// server; the mock API already checks them by user name.
import { CURRENT_USER } from './constants';

export const ROLES = { MANAGER: 'Manager / TL', SALES: 'Sales', PM: 'PM' };

// Placeholder addresses for the PM list. Replace with the PMs' real email addresses.
export const pmEmail = (name) => `${String(name).trim().toLowerCase().replace(/[^a-z]+/g, '.')}@dataxing.com`;

export const USERS = [
  { ...CURRENT_USER, role: ROLES.MANAGER },
  { name: 'Vishal', email: 'vishal@dataxing.local', role: ROLES.SALES },
  { name: 'Gagan', email: 'gagan@dataxing.local', role: ROLES.SALES },
  { name: 'Priya Nair', email: pmEmail('Priya Nair'), role: ROLES.PM },
];

export const userByName = (name) => USERS.find((u) => u.name === name) || null;

export const isManager = (user) => user?.role === ROLES.MANAGER;

// The Sales (Bidding) pages are read-only for the PM team.
export const canEditBids = (user) => Boolean(user) && user.role !== ROLES.PM;

// Anyone in Sales can take an unassigned bid; once it is assigned only Managers / TLs can change or clear it.
export const canAssignBid = (user, bid) => isManager(user) || (canEditBids(user) && !bid.assignedTo);

// Whose client replies someone is notified of: Sales their own and unassigned bids, Managers / TLs all of them.
export const followsBid = (user, bid) => isManager(user) || (canEditBids(user) && (!bid.assignedTo || bid.assignedTo === user.name));

// PM notes of a raised order.
export const canEditPmNotes = isManager;

// Approve / reject an order below the minimum value.
export const canApproveOrders = isManager;

export const ASSIGNMENT_LOCKED = 'Only a Manager / TL can change the assignment once a bid is assigned.';
export const SALES_READ_ONLY = 'The Sales pages are read-only for the PM team.';
export const PM_NOTES_LOCKED = 'Only a Manager / TL can change PM notes.';
