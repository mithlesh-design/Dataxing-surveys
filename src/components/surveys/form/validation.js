import { isPanelCountry } from '../../../data/constants';

export const isHttpUrl = (value) => {
  if (!value) return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

const isNumber = (v) => v !== '' && v !== null && v !== undefined && !Number.isNaN(Number(v));
const isInt = (v) => isNumber(v) && Number.isInteger(Number(v));

export const validateSurvey = (form) => {
  const fields = {};
  const children = {};

  if (!form.projectName.trim()) fields.projectName = 'Project Name is required.';
  else if (form.projectName.trim().length > 60) fields.projectName = 'Keep the Project Name under 60 characters.';

  if (!String(form.projectNumber).trim()) fields.projectNumber = 'Project ID is required.';
  else if (!/^[A-Za-z0-9]+$/.test(String(form.projectNumber).trim()))
    fields.projectNumber = 'Use letters and numbers only (the DXD- prefix is added for you).';

  if (!form.devices.mobile && !form.devices.desktop && !form.devices.tablet)
    fields.devices = 'Select at least one device.';
  if (!form.description) fields.description = 'Choose a description.';
  if (!form.pmName) fields.pmName = 'Choose a PM.';
  if (!form.client) fields.client = 'Choose a client.';

  if (!isNumber(form.clientIr)) fields.clientIr = 'IR is required.';
  else if (Number(form.clientIr) <= 0 || Number(form.clientIr) > 100) fields.clientIr = 'IR must be between 1 and 100.';

  if (!isInt(form.surveyLength) || Number(form.surveyLength) < 1)
    fields.surveyLength = 'Survey Length must be a whole number of at least 1 minute.';

  if (!isInt(form.speederLimit) || Number(form.speederLimit) < 0)
    fields.speederLimit = 'Speeder Limit must be a whole number (0 or more).';
  else if (isInt(form.surveyLength) && Number(form.speederLimit) >= Number(form.surveyLength) && Number(form.speederLimit) > 0)
    fields.speederLimit = 'Speeder Limit must be shorter than the Survey Length.';

  if (!form.startDate) fields.startDate = 'Start Date is required.';
  if (!form.endDate) fields.endDate = 'End Date is required.';
  else if (form.startDate && form.endDate < form.startDate) fields.endDate = 'End Date must be on or after the Start Date.';

  if (!isNumber(form.costPerInterview) || Number(form.costPerInterview) <= 0)
    fields.costPerInterview = 'Cost Per Interview must be greater than 0.';

  if (!form.currency.trim()) fields.currency = 'Currency is required.';
  else if (!/^[A-Za-z]{3}$/.test(form.currency.trim())) fields.currency = 'Use a 3-letter currency code, e.g. USD.';

  if (!form.surveyUrlIdentifier.trim()) fields.surveyUrlIdentifier = 'Survey URL Identifier is required.';
  else if (!/^[A-Za-z0-9_-]+$/.test(form.surveyUrlIdentifier.trim()))
    fields.surveyUrlIdentifier = 'Use letters, numbers, - or _ only.';

  if (!form.children.length) fields.countries = 'Select at least one country.';

  form.children.forEach((c) => {
    const e = {};
    if (!isInt(c.clientQuota) || Number(c.clientQuota) < 1) e.clientQuota = 'Required, minimum 1.';
    if (c.suffix && !/^[A-Za-z0-9_-]+$/.test(c.suffix)) e.suffix = 'Letters, numbers, - or _ only.';

    if (c.useUniqueLinks) {
      if (!c.liveLinks.length) e.liveLinks = 'Upload a CSV with at least one live link.';
    } else {
      if (!c.testUrl.trim()) e.testUrl = 'Survey Test URL is required.';
      else if (!isHttpUrl(c.testUrl)) e.testUrl = 'Enter a valid URL starting with http:// or https://';
      if (!c.liveUrl.trim()) e.liveUrl = 'Survey Live URL is required.';
      else if (!isHttpUrl(c.liveUrl)) e.liveUrl = 'Enter a valid URL starting with http:// or https://';
    }
    if (c.preScreen && !c.preScreenQuestionIds.length) e.preScreenQuestionIds = 'Pick at least one pre-screen question.';

    if (isPanelCountry(c.code)) {
      // Set on the Schedule page: a project can be created before its panel launch is decided.
      const messages = c.sendSurvey.sms || c.sendSurvey.whatsapp;
      if (messages && !c.smsName.trim()) e.smsName = 'Required to send by SMS or WhatsApp.';
      else if (c.smsName.length > 30) e.smsName = 'Maximum 30 characters.';
      if (c.dxQuotaEnabled && (!isInt(c.dxQuota) || Number(c.dxQuota) < 1)) e.dxQuota = 'DX Quota must be at least 1.';
      ['completePoints', 'terminatePoints', 'overQuotaPoints'].forEach((k) => {
        if (!isInt(c[k]) || Number(c[k]) < 0) e[k] = 'Enter a whole number (0 or more).';
      });
    }
    if (Object.keys(e).length) children[c.code] = e;
  });

  const childCount = Object.values(children).reduce((n, e) => n + Object.keys(e).length, 0);
  return { fields, children, count: Object.keys(fields).length + childCount };
};

export const validatePartner = (p, { childCodes, questionIds }) => {
  const e = {};
  [
    ['completedUrl', 'Completed URL'],
    ['quotaFullUrl', 'Quota Full URL'],
    ['terminateUrl', 'Terminate URL'],
    ['qualityTerminateUrl', 'Quality Terminate URL'],
  ].forEach(([k, label]) => {
    if (!p[k].trim()) e[k] = `${label} is required.`;
    else if (!isHttpUrl(p[k])) e[k] = 'Enter a valid URL starting with http:// or https://';
  });
  if (p.callbackUrl.trim() && !isHttpUrl(p.callbackUrl)) e.callbackUrl = 'Enter a valid URL starting with http:// or https://';
  if (!isInt(p.quota) || Number(p.quota) < 1) e.quota = 'Quota must be a whole number of at least 1.';
  if (p.vendorCpi !== '' && (!isNumber(p.vendorCpi) || Number(p.vendorCpi) < 0)) e.vendorCpi = 'Vendor CPI must be a positive number.';
  if (p.markets !== 'all' && !p.markets.filter((m) => childCodes.includes(m)).length)
    e.markets = 'Pick at least one market.';
  if (p.prescreenVisibility && questionIds.length && !p.prescreenQuestionIds.length)
    e.prescreenQuestionIds = 'Tick at least one question.';
  return e;
};

export const validateEmailTemplate = (t) => {
  const e = {};
  if (!t.name.trim()) e.name = 'Template name is required.';
  else if (t.name.trim().length > 60) e.name = 'Maximum 60 characters.';
  if (!t.subject.trim()) e.subject = 'Subject is required.';
  else if (t.subject.trim().length > 150) e.subject = 'Maximum 150 characters.';
  if (!t.body.trim()) e.body = 'Body is required.';
  return e;
};

// `sendAt` is a datetime-local value (local time, "YYYY-MM-DDTHH:mm").
export const validateEmailSchedule = (s) => {
  const e = {};
  if (!s.templateId) e.templateId = 'Choose a template.';
  const at = s.sendAt ? new Date(s.sendAt) : null;
  if (!at || Number.isNaN(at.getTime())) e.sendAt = 'Choose a send date and time.';
  else if (at.getTime() <= Date.now()) e.sendAt = 'Send time must be in the future.';
  if (s.audience === 'limit' && (!isInt(s.limit) || Number(s.limit) < 1)) e.limit = 'Enter a whole number of at least 1.';
  return e;
};
