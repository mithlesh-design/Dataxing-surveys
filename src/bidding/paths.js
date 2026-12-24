// Route builders for the Bidding module (mirrors utils/routes.js for Surveys).
export const BIDDING_PATH = '/admin/bidding';
export const createBidPath = () => `${BIDDING_PATH}/new`;
// Bid detail workspace; `section` is one of email | specs | project.
export const bidPath = (id, section = '') => `${BIDDING_PATH}/details/${id}${section ? `/${section}` : ''}`;
// The Bidding module's other pages (sub-navigation under Bidding).
export const followUpsPath = () => `${BIDDING_PATH}/follow-ups`;
export const insightsPath = () => `${BIDDING_PATH}/insights`;
export const reportsPath = () => `${BIDDING_PATH}/reports`;
export const templatesPath = () => `${BIDDING_PATH}/templates`;
