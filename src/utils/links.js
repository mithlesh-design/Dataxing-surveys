import { parseYmd } from './format';

export const appBase = () => `${window.location.origin}${window.location.pathname}`;

export const dynamicLinks = (survey) => {
  const q = `surveyid=${survey.surveyUniqueId}&userid={userid}`;
  return [
    ['Complete URL', `${appBase()}#/surveys/completed?${q}`],
    ['Over Quota URL', `${appBase()}#/surveys/overquota?${q}`],
    ['Terminate URL', `${appBase()}#/surveys/terminate?${q}`],
    ['Quality Terminate URL', `${appBase()}#/surveys/qualityterminate?${q}`],
  ];
};

export const staticLinks = () => [
  ['Complete URL', `${appBase()}#/completed?userid={userid}`],
  ['Over Quota URL', `${appBase()}#/overquota?userid={userid}`],
  ['Terminate URL', `${appBase()}#/terminate?userid={userid}`],
  ['Quality Terminate URL', `${appBase()}#/qualityterminate?userid={userid}`],
];

export const partnerEntryLink = (partner, child) =>
  `${appBase()}#/p?partnerid=${partner.id}&surveyid=${child.id}&rid={respondent_id}`;

// Start date carries the creation time when the survey was created that day; end date closes at 23:59.
export const surveyStart = (survey) => {
  const d = parseYmd(survey.startDate);
  const created = new Date(survey.createdAt);
  if (d && created.toDateString() === d.toDateString()) d.setHours(created.getHours(), created.getMinutes());
  return d;
};

export const surveyEnd = (survey) => {
  const d = parseYmd(survey.endDate);
  if (d) d.setHours(23, 59);
  return d;
};

export const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
};
