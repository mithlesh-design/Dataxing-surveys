import { newChild } from '../../../api/seed';
import { isPanelCountry } from '../../../data/constants';
import { addMonths, todayYmd } from '../../../utils/format';

const NUMERIC_CHILD_KEYS = ['clientQuota', 'completePoints', 'terminatePoints', 'overQuotaPoints', 'qualityTerminatePoints', 'dxQuota'];

// A project ends 2 months after it starts unless another end date is entered.
const PROJECT_MONTHS = 2;
export const defaultEndDate = (startDate) => (startDate ? addMonths(startDate, PROJECT_MONTHS) : '');

// Panel launch settings of a panel market: set on the market's Schedule page, not in the project setup.
export const LAUNCH_KEYS = [
  'smsName',
  'preScreen',
  'preScreenQuestionIds',
  'pointAllocation',
  'dxQuotaEnabled',
  'dxQuota',
  'sendSurvey',
  'completePoints',
  'terminatePoints',
  'overQuotaPoints',
  'disclaimer',
];
const isLaunchKey = (child, key) => isPanelCountry(child.code) && LAUNCH_KEYS.includes(key);
export const launchSettings = (child) => Object.fromEntries(Object.entries(child).filter(([k]) => isLaunchKey(child, k)));
export const marketSettings = (child) => Object.fromEntries(Object.entries(child).filter(([k]) => !isLaunchKey(child, k)));

// Form inputs work with strings; the API stores numbers.
const childToForm = (child) => {
  const out = { ...newChild(child.code), ...child };
  NUMERIC_CHILD_KEYS.forEach((k) => {
    out[k] = out[k] === undefined || out[k] === null ? '' : String(out[k]);
  });
  out.sendSurvey = { ...out.sendSurvey };
  out.preScreenQuestionIds = [...(out.preScreenQuestionIds || [])];
  out.liveLinks = [...(out.liveLinks || [])];
  out.testLinks = [...(out.testLinks || [])];
  return out;
};

export const formChild = (code) => childToForm(newChild(code));

export const emptyForm = () => ({
  projectName: '',
  projectNumber: '',
  validateStartEndIp: true,
  validateCountry: true,
  devices: { mobile: true, desktop: true, tablet: true },
  description: '',
  pmName: '',
  status: 'Test',
  client: '',
  clientIr: '',
  surveyLength: '0',
  speederLimit: '0',
  startDate: todayYmd(),
  endDate: defaultEndDate(todayYmd()),
  costPerInterview: '0',
  currency: '',
  excludeSurveys: [],
  surveyUrlIdentifier: 'id',
  children: [formChild('IN')],
});

const parentToForm = (s) => ({
  projectName: s.projectName,
  projectNumber: s.projectNumber,
  validateStartEndIp: s.validateStartEndIp,
  validateCountry: s.validateCountry,
  devices: { ...s.devices },
  description: s.description,
  pmName: s.pmName,
  status: s.status,
  client: s.client,
  clientIr: String(s.clientIr),
  surveyLength: String(s.surveyLength),
  speederLimit: String(s.speederLimit),
  startDate: s.startDate,
  endDate: s.endDate,
  costPerInterview: String(s.costPerInterview),
  currency: s.currency,
  excludeSurveys: [...(s.excludeSurveys || [])],
  surveyUrlIdentifier: s.surveyUrlIdentifier,
});

export const formFromSurvey = (survey) => ({
  ...parentToForm(survey),
  children: survey.children.map(childToForm),
});

// Prefill for "Group Clone" (all markets) and "Duplicate" (one market). IDs are dropped so the
// API creates a brand-new project; the Project ID must be re-entered because it has to be unique.
export const clonePrefill = (survey, onlyChildId = null) => {
  const today = todayYmd();
  const children = survey.children
    .filter((c) => !onlyChildId || c.id === onlyChildId)
    .map((c) => {
      const { id, ...rest } = childToForm(c);
      return { ...rest, status: 'Test' };
    });
  return {
    ...parentToForm(survey),
    projectName: `${survey.projectName} Copy`,
    projectNumber: '',
    status: 'Test',
    startDate: today,
    endDate: survey.endDate >= today ? survey.endDate : defaultEndDate(today),
    excludeSurveys: Array.from(new Set([...(survey.excludeSurveys || []), survey.projectName])),
    children,
  };
};

export const toPayload = (form) => ({
  ...form,
  projectName: form.projectName.trim(),
  projectNumber: String(form.projectNumber).trim().toUpperCase(),
  currency: form.currency.trim().toUpperCase(),
  children: form.children.map((c) => {
    const out = { ...c };
    NUMERIC_CHILD_KEYS.forEach((k) => {
      out[k] = Number(out[k]) || 0;
    });
    if (!out.preScreen) out.preScreenQuestionIds = [];
    if (!out.dxQuotaEnabled) out.dxQuota = 0;
    return out;
  }),
});
