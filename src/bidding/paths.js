// Route builders for the Bidding module (mirrors utils/routes.js for Surveys).
export const BIDDING_PATH = '/admin/bidding';
export const createBidPath = () => `${BIDDING_PATH}/new`;
// Bid detail workspace; `section` is one of email | specs | project.
export const bidPath = (id, section = '') => `${BIDDING_PATH}/details/${id}${section ? `/${section}` : ''}`;
