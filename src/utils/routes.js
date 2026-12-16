// Route builders for the unified Surveys module.
export const SURVEYS_PATH = '/admin/surveys';
export const surveyPath = (id, section = '') => `${SURVEYS_PATH}/${id}${section ? `/${section}` : ''}`;
// `fromOrder`: an Order ID (DXD-…) from the Orders page; the form starts prefilled from that order.
export const createSurveyPath = ({ cloneFrom, market, fromOrder } = {}) => {
  const q = new URLSearchParams();
  if (cloneFrom) q.set('clone', cloneFrom);
  if (market) q.set('market', market);
  if (fromOrder) q.set('order', fromOrder);
  const qs = q.toString();
  return `${SURVEYS_PATH}/new${qs ? `?${qs}` : ''}`;
};
// Child project (one market of a survey) workspace.
export const childPath = (id, code, section = '') => `${SURVEYS_PATH}/${id}/child/${code}${section ? `/${section}` : ''}`;
