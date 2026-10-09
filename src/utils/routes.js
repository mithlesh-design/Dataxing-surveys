// Route builders for the unified Surveys module.
export const SURVEYS_PATH = '/admin/surveys';
export const surveyPath = (id, section = '') => `${SURVEYS_PATH}/${id}${section ? `/${section}` : ''}`;
export const createSurveyPath = ({ cloneFrom, market } = {}) => {
  const q = new URLSearchParams();
  if (cloneFrom) q.set('clone', cloneFrom);
  if (market) q.set('market', market);
  const qs = q.toString();
  return `${SURVEYS_PATH}/new${qs ? `?${qs}` : ''}`;
};
// Child project (one market of a survey) workspace.
export const childPath = (id, code, section = '') => `${SURVEYS_PATH}/${id}/child/${code}${section ? `/${section}` : ''}`;
