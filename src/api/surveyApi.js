// Mock REST layer for surveys. Persists to localStorage and simulates network latency,
// so every screen goes through real loading / success / error paths.
import {
  CLIENTS,
  PARTNER_DIRECTORY,
  PM_NAMES,
  PRESCREEN_QUESTIONS,
  PROJECT_ID_PREFIX,
  SURVEY_STATUSES,
  countryName,
  isPanelCountry,
} from '../data/constants';
import { aggregateHits, HIT } from '../utils/stats';
import { formatDateTime } from '../utils/format';
import { uuid, randomUniqueId } from '../utils/ids';
import { buildSeed, newChild } from './seed';

const DB_KEY = 'dx-admin-db';
const DB_VERSION = 3;
// Set localStorage "dx-fail-rate" to a value between 0 and 1 to simulate flaky network calls.
const FAIL_RATE_KEY = 'dx-fail-rate';

export class ApiError extends Error {
  constructor(message, { status = 400, field } = {}) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

let db = null;

const loadDb = () => {
  if (db) return db;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.version === DB_VERSION) {
        db = parsed;
        normalize(db);
        return db;
      }
    }
  } catch {
    // corrupted or unavailable storage: fall through to a fresh seed
  }
  db = { version: DB_VERSION, surveys: buildSeed() };
  normalize(db);
  persist();
  return db;
};

// Collections added after DB_VERSION 3: fill them in place so existing local data is kept.
const normalize = (state) => {
  state.surveys.forEach((s) => {
    if (!Array.isArray(s.emailTemplates)) s.emailTemplates = [];
    if (!Array.isArray(s.emailSchedules)) s.emailSchedules = [];
  });
};

const persist = () => {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    // storage full / private mode: keep working in memory
  }
};

export const readDb = () => loadDb();

export const resetDemoData = () => {
  db = { version: DB_VERSION, surveys: buildSeed() };
  normalize(db);
  persist();
};

const clone = (value) => JSON.parse(JSON.stringify(value));

const request = async (fn, { min = 300, max = 700 } = {}) => {
  await new Promise((r) => setTimeout(r, min + Math.random() * (max - min)));
  let failRate = 0;
  try {
    failRate = Number(localStorage.getItem(FAIL_RATE_KEY)) || 0;
  } catch {
    failRate = 0;
  }
  if (failRate > 0 && Math.random() < failRate) {
    throw new ApiError('Network error: the server could not be reached. Please try again.', { status: 503 });
  }
  return fn(loadDb());
};

const findSurvey = (state, id) => {
  const survey = state.surveys.find((s) => s.id === id);
  if (!survey) throw new ApiError('Survey not found. It may have been deleted.', { status: 404 });
  return survey;
};

export const projectIdOf = (survey) => `${PROJECT_ID_PREFIX}${survey.projectNumber}`;
export const childNameOf = (survey, child) =>
  `${survey.projectName}_${child.code}${child.suffix ? `_${child.suffix}` : ''}`;
export const totalQuota = (survey) => survey.children.reduce((sum, c) => sum + (Number(c.clientQuota) || 0), 0);

// ---------- list / filters ----------

const contains = (haystack, needle) => String(haystack || '').toLowerCase().includes(needle.trim().toLowerCase());

const matchesFilters = (s, f = {}, headerCountry = '') => {
  if (headerCountry && !s.children.some((c) => c.code === headerCountry)) return false;
  if (f.startDate && s.startDate < f.startDate) return false;
  if (f.endDate && s.startDate > f.endDate) return false;
  if (f.pmName && s.pmName !== f.pmName) return false;
  if (f.status && s.status !== f.status && !s.children.some((c) => c.status === f.status)) return false;
  if (f.projectName && !contains(s.projectName, f.projectName) && !s.children.some((c) => contains(childNameOf(s, c), f.projectName)))
    return false;
  if (f.projectId && !contains(projectIdOf(s), f.projectId)) return false;
  if (f.clientName && !contains(s.client, f.clientName)) return false;
  if (f.surveyUniqueId && !contains(s.surveyUniqueId, f.surveyUniqueId)) return false;
  if (f.country && !s.children.some((c) => c.code === f.country)) return false;
  return true;
};

const summarize = (s) => {
  const { hits, testUsers, changeLog, emailTemplates, emailSchedules, ...rest } = s;
  return {
    ...clone(rest),
    projectId: projectIdOf(s),
    clientQuota: totalQuota(s),
    stats: aggregateHits(hits),
    partnerCount: s.partners.length,
    children: s.children.map((c) => ({
      ...clone(c),
      projectName: childNameOf(s, c),
      countryName: countryName(c.code),
      stats: aggregateHits(hits, (h) => h[HIT.CODE] === c.code),
    })),
  };
};

const sortedFiltered = (state, filters, headerCountry) =>
  state.surveys
    .filter((s) => matchesFilters(s, filters, headerCountry))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

// ---------- change log ----------

const FIELD_LABELS = {
  projectName: 'Project Name',
  projectNumber: 'Project ID',
  validateStartEndIp: 'Validate Start-End IP',
  validateCountry: 'Validate Country',
  devices: 'Device Compatibility',
  description: 'Description',
  pmName: 'PM Name',
  status: 'Survey Status',
  client: 'Client',
  clientIr: 'IR',
  surveyLength: 'Survey Length',
  speederLimit: 'Speeder Limit',
  startDate: 'Start Date',
  endDate: 'End Date',
  costPerInterview: 'Cost Per Interview',
  currency: 'Currency',
  excludeSurveys: 'Exclude Survey Completes',
  surveyUrlIdentifier: 'Survey URL Identifier',
};

const CHILD_FIELD_LABELS = {
  suffix: 'Child Project Name',
  clientQuota: 'Client Quota',
  status: 'Survey Status',
  smsName: 'SMS/WhatsApp Name',
  preScreen: 'Add pre screening questions',
  preScreenQuestionIds: 'Pre Screen Questions',
  pointAllocation: 'Point Allocation',
  dxQuotaEnabled: 'DX Quota',
  dxQuota: 'DX Quota Limit',
  sendSurvey: 'Send Survey',
  completePoints: 'Complete Points',
  terminatePoints: 'Terminate Points',
  overQuotaPoints: 'Over Quota Points',
  disclaimer: 'Disclaimer',
  verisoul: 'Verisoul',
  useUniqueLinks: 'Use Unique Links',
  liveLinksFile: 'Live Unique Links CSV',
  testLinksFile: 'Test Unique Links CSV',
  testUrl: 'Survey Test URL',
  liveUrl: 'Survey Live URL',
};

const displayValue = (key, value) => {
  if (value === undefined || value === null || value === '') return '(empty)';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) {
    if (key === 'preScreenQuestionIds') return value.length ? `${value.length} question(s)` : '(empty)';
    return value.length ? value.join(', ') : '(empty)';
  }
  if (typeof value === 'object') {
    const on = Object.entries(value).filter(([, v]) => v).map(([k]) => k);
    return on.length ? on.join(', ') : '(none)';
  }
  if (key === 'projectNumber') return `${PROJECT_ID_PREFIX}${value}`;
  if (key === 'disclaimer' || key === 'body') return String(value).length > 40 ? `${String(value).slice(0, 40)}…` : String(value);
  return String(value);
};

const diff = (labels, before, after) =>
  Object.keys(labels)
    .filter((key) => key in after && JSON.stringify(before[key] ?? '') !== JSON.stringify(after[key] ?? ''))
    .map((key) => ({ key, field: labels[key], from: displayValue(key, before[key]), to: displayValue(key, after[key]) }));

const log = (survey, entry) => {
  survey.changeLog.unshift({ id: uuid(), at: new Date().toISOString(), ...entry });
};

// `code` tags entries that belong to one child project (market).
const logDiffs = (survey, who, target, changes, code) => {
  const statusChanges = changes.filter((c) => c.key === 'status');
  const otherChanges = changes.filter((c) => c.key !== 'status');
  const tag = code ? { code } : {};
  if (otherChanges.length) log(survey, { who, action: 'update', target, changes: otherChanges, ...tag });
  if (statusChanges.length) log(survey, { who, action: 'status_change', target, changes: statusChanges, ...tag });
};

// ---------- validation ----------

const ensureUnique = (state, payload, ignoreId) => {
  const others = state.surveys.filter((s) => s.id !== ignoreId);
  if (others.some((s) => s.projectNumber === String(payload.projectNumber).trim())) {
    throw new ApiError(`Project ID ${PROJECT_ID_PREFIX}${payload.projectNumber} already exists. Please use a different Project ID.`, {
      status: 409,
      field: 'projectNumber',
    });
  }
  if (others.some((s) => s.projectName.toLowerCase() === payload.projectName.trim().toLowerCase())) {
    throw new ApiError(`A survey named "${payload.projectName.trim()}" already exists.`, { status: 409, field: 'projectName' });
  }
  if (!payload.children?.length) throw new ApiError('Select at least one country.', { field: 'countries' });
};

const PARENT_KEYS = Object.keys(FIELD_LABELS);

const pickParent = (payload) => {
  const out = {};
  PARENT_KEYS.forEach((k) => {
    if (k in payload) out[k] = typeof payload[k] === 'string' ? payload[k].trim() : payload[k];
  });
  return out;
};

const pickChild = (c) => {
  const base = newChild(c.code);
  const out = {};
  Object.keys(base).forEach((k) => {
    if (k in c) out[k] = typeof c[k] === 'string' && k !== 'disclaimer' ? c[k].trim() : c[k];
  });
  return out;
};

// ---------- email templates / schedules (child projects in panel markets) ----------

const TEMPLATE_LABELS = { name: 'Template Name', subject: 'Subject', body: 'Body', active: 'Active' };
const SCHEDULE_LABELS = { templateName: 'Template', sendAt: 'Send At', audience: 'Audience' };

const findChild = (survey, code) => {
  const child = survey.children.find((c) => c.code === code);
  if (!child) throw new ApiError('Child survey not found.', { status: 404 });
  return child;
};

// Displayed status: a scheduled email counts as sent once its send time has passed.
export const emailScheduleStatus = (entry, now = Date.now()) => {
  if (entry.status === 'Cancelled') return 'Cancelled';
  return new Date(entry.sendAt).getTime() <= now ? 'Sent' : 'Scheduled';
};

const isPending = (entry) => emailScheduleStatus(entry) === 'Scheduled';

export const audienceLabel = (entry) => (entry.audience === 'limit' ? `Up to ${entry.limit} panelists` : 'All eligible panelists');

const scheduleView = (entry) => ({ templateName: entry.templateName, sendAt: formatDateTime(entry.sendAt), audience: audienceLabel(entry) });

// ---------- public API ----------

export const surveyApi = {
  // statusCounts are computed before the status filter so lifecycle tabs can show every bucket's size.
  list: ({ filters = {}, page = 1, pageSize = 10, headerCountry } = {}) =>
    request((state) => {
      const unscoped = sortedFiltered(state, { ...filters, status: '' }, headerCountry);
      const statusCounts = { '': unscoped.length };
      SURVEY_STATUSES.forEach((st) => {
        statusCounts[st] = unscoped.filter((s) => s.status === st || s.children.some((c) => c.status === st)).length;
      });
      const all = filters.status ? sortedFiltered(state, filters, headerCountry) : unscoped;
      const start = (page - 1) * pageSize;
      return { items: all.slice(start, start + pageSize).map(summarize), total: all.length, statusCounts };
    }),

  exportAll: ({ filters, headerCountry } = {}) =>
    request((state) => sortedFiltered(state, filters, headerCountry).map(summarize)),

  get: (id) => request((state) => clone(findSurvey(state, id)), { min: 250, max: 550 }),

  options: () =>
    request(
      (state) => ({
        clients: CLIENTS,
        pms: PM_NAMES,
        partners: PARTNER_DIRECTORY,
        prescreenQuestions: PRESCREEN_QUESTIONS,
        projects: state.surveys
          .slice()
          .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
          .map((s) => ({ id: s.id, projectName: s.projectName })),
      }),
      { min: 400, max: 800 },
    ),

  create: (payload, who) =>
    request((state) => {
      ensureUnique(state, payload);
      const taken = new Set(state.surveys.map((s) => s.surveyUniqueId));
      const now = new Date().toISOString();
      const survey = {
        id: uuid(),
        surveyUniqueId: randomUniqueId(taken),
        ...pickParent(payload),
        ipUnique: false,
        createdAt: now,
        updatedAt: now,
        children: payload.children.map((c) => newChild(c.code, { ...pickChild(c), id: uuid() })),
        partners: [],
        hits: [],
        testUsers: [],
        emailTemplates: [],
        emailSchedules: [],
        changeLog: [],
      };
      log(survey, { who, action: 'create', target: survey.projectName });
      state.surveys.push(survey);
      persist();
      return clone(survey);
    }),

  update: (id, payload, who) =>
    request((state) => {
      const survey = findSurvey(state, id);
      ensureUnique(state, payload, id);
      const before = clone(survey);
      Object.assign(survey, pickParent(payload));
      logDiffs(survey, who, survey.projectName, diff(FIELD_LABELS, before, survey));

      const incoming = payload.children;
      const kept = [];
      incoming.forEach((c) => {
        const existing = c.id && survey.children.find((x) => x.id === c.id);
        if (existing) {
          const prev = clone(existing);
          Object.assign(existing, pickChild(c));
          logDiffs(survey, who, childNameOf(survey, existing), diff(CHILD_FIELD_LABELS, prev, existing), existing.code);
          kept.push(existing);
        } else {
          const child = newChild(c.code, { ...pickChild(c), id: uuid() });
          kept.push(child);
          log(survey, { who, action: 'create', target: childNameOf(survey, child), code: child.code });
        }
      });
      survey.children
        .filter((c) => !kept.includes(c))
        .forEach((c) => {
          log(survey, { who, action: 'delete', target: childNameOf(survey, c), code: c.code });
          survey.hits = survey.hits.filter((h) => h[HIT.CODE] !== c.code);
          survey.testUsers = survey.testUsers.filter((t) => t.code !== c.code);
          survey.emailTemplates = survey.emailTemplates.filter((t) => t.code !== c.code);
          survey.emailSchedules = survey.emailSchedules.filter((e) => e.code !== c.code);
          survey.partners.forEach((p) => {
            if (Array.isArray(p.markets)) p.markets = p.markets.filter((m) => m !== c.code);
          });
        });
      survey.children = kept;
      survey.updatedAt = new Date().toISOString();
      persist();
      return clone(survey);
    }),

  // childId === null changes the parent status and cascades to every child market.
  setStatus: (surveyId, childId, status, who) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      if (childId) {
        const child = survey.children.find((c) => c.id === childId);
        if (!child) throw new ApiError('Child survey not found.', { status: 404 });
        const from = child.status;
        child.status = status;
        log(survey, {
          who,
          action: 'status_change',
          target: childNameOf(survey, child),
          code: child.code,
          changes: [{ field: 'Survey Status', from, to: status }],
        });
      } else {
        const from = survey.status;
        survey.status = status;
        log(survey, { who, action: 'status_change', target: survey.projectName, changes: [{ field: 'Survey Status', from, to: status }] });
        survey.children.forEach((c) => {
          if (c.status !== status) {
            log(survey, {
              who,
              action: 'status_change',
              target: childNameOf(survey, c),
              code: c.code,
              changes: [{ field: 'Survey Status', from: c.status, to: status }],
            });
            c.status = status;
          }
        });
      }
      survey.updatedAt = new Date().toISOString();
      persist();
      return true;
    }),

  addPartner: (surveyId, data, who) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      if (survey.partners.some((p) => p.partnerId === data.partnerId)) {
        throw new ApiError(`${data.name} is already assigned to this survey.`, { status: 409 });
      }
      const partner = { ...data, id: uuid(), createdAt: new Date().toISOString() };
      survey.partners.push(partner);
      log(survey, {
        who,
        action: 'partner_add',
        target: survey.projectName,
        changes: [{ field: 'Partner', from: '(none)', to: `${data.name} (quota ${data.quota})` }],
      });
      persist();
      return clone(partner);
    }),

  updatePartner: (surveyId, partnerRowId, data, who) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      const partner = survey.partners.find((p) => p.id === partnerRowId);
      if (!partner) throw new ApiError('Partner not found on this survey.', { status: 404 });
      const labels = {
        completedUrl: 'Completed URL',
        quotaFullUrl: 'Quota Full URL',
        terminateUrl: 'Terminate URL',
        qualityTerminateUrl: 'Quality Terminate URL',
        callbackUrl: 'Status Callback URL',
        quota: 'Quota',
        vendorCpi: 'Vendor CPI',
        markets: 'Market Assignment',
        verisoul: 'Verisoul',
        status: 'Survey Status',
        prescreenVisibility: 'Pre-screening visibility',
      };
      const prev = clone(partner);
      Object.assign(partner, data);
      const changes = diff(labels, prev, partner).map((c) =>
        c.key === 'markets' ? { ...c, from: prev.markets === 'all' ? 'All Markets' : c.from, to: partner.markets === 'all' ? 'All Markets' : c.to } : c,
      );
      if (changes.length) log(survey, { who, action: 'partner_update', target: `${survey.projectName} / ${partner.name}`, changes });
      persist();
      return clone(partner);
    }),

  removePartner: (surveyId, partnerRowId, who) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      const partner = survey.partners.find((p) => p.id === partnerRowId);
      if (!partner) throw new ApiError('Partner not found on this survey.', { status: 404 });
      survey.partners = survey.partners.filter((p) => p.id !== partnerRowId);
      log(survey, {
        who,
        action: 'partner_remove',
        target: survey.projectName,
        changes: [{ field: 'Partner', from: partner.name, to: '(removed)' }],
      });
      persist();
      return true;
    }),

  createTestUser: (surveyId, childId) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      const child = survey.children.find((c) => c.id === childId);
      if (!child) throw new ApiError('Child survey not found.', { status: 404 });
      if (!child.testUrl && !(child.useUniqueLinks && child.testLinks.length)) {
        throw new ApiError(`${childNameOf(survey, child)} has no Survey Test URL. Add one in Surveys → Update before testing.`);
      }
      const ts = Date.now();
      const user = { id: uuid(), userId: uuid(), code: child.code, status: 'pending', startedAt: new Date(ts).toISOString() };
      survey.testUsers.push(user);
      // 'S' = started, no outcome yet: counts as a hit only.
      survey.hits.push([ts, child.code, 'T', 'S', null, 0]);
      persist();
      return clone(user);
    }),

  // data.id present = update. Templates belong to one child project (market).
  saveEmailTemplate: (surveyId, code, data, who) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      const child = findChild(survey, code);
      const name = String(data.name || '').trim();
      const subject = String(data.subject || '').trim();
      const body = String(data.body || '');
      if (!name) throw new ApiError('Template name is required.', { field: 'name' });
      if (!subject) throw new ApiError('Subject is required.', { field: 'subject' });
      if (!body.trim()) throw new ApiError('Body is required.', { field: 'body' });
      if (survey.emailTemplates.some((t) => t.code === code && t.id !== data.id && t.name.toLowerCase() === name.toLowerCase())) {
        throw new ApiError(`A template named "${name}" already exists for this market.`, { status: 409, field: 'name' });
      }
      const now = new Date().toISOString();
      const target = `${childNameOf(survey, child)} / Email template "${name}"`;
      let template;
      if (data.id) {
        template = survey.emailTemplates.find((t) => t.id === data.id && t.code === code);
        if (!template) throw new ApiError('Template not found. It may have been deleted.', { status: 404 });
        if (template.active && !data.active && survey.emailSchedules.some((e) => e.templateId === template.id && isPending(e))) {
          throw new ApiError('This template is used by a scheduled email. Cancel that email before deactivating the template.', { field: 'active' });
        }
        const prev = clone(template);
        Object.assign(template, { name, subject, body, active: !!data.active, updatedAt: now });
        const changes = diff(TEMPLATE_LABELS, prev, template);
        if (changes.length) log(survey, { who, action: 'update', target, code, changes });
        survey.emailSchedules.forEach((e) => {
          if (e.templateId === template.id && isPending(e)) e.templateName = name;
        });
      } else {
        template = { id: uuid(), code, name, subject, body, active: !!data.active, createdAt: now, updatedAt: now };
        survey.emailTemplates.push(template);
        log(survey, { who, action: 'create', target, code });
      }
      persist();
      return clone(template);
    }),

  deleteEmailTemplate: (surveyId, templateId, who) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      const template = survey.emailTemplates.find((t) => t.id === templateId);
      if (!template) throw new ApiError('Template not found. It may have been deleted.', { status: 404 });
      const pending = survey.emailSchedules.filter((e) => e.templateId === templateId && isPending(e)).length;
      if (pending) {
        throw new ApiError(`"${template.name}" is used by ${pending} scheduled email(s). Cancel them before deleting the template.`, { status: 409 });
      }
      survey.emailTemplates = survey.emailTemplates.filter((t) => t.id !== templateId);
      const child = survey.children.find((c) => c.code === template.code);
      log(survey, {
        who,
        action: 'delete',
        target: `${child ? childNameOf(survey, child) : survey.projectName} / Email template "${template.name}"`,
        code: template.code,
      });
      persist();
      return true;
    }),

  // data: { id?, templateId, sendAt (ISO), audience: 'all' | 'limit', limit }
  saveEmailSchedule: (surveyId, code, data, who) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      const child = findChild(survey, code);
      if (!isPanelCountry(code)) throw new ApiError(`${countryName(code)} is not a DataXing panel market, so emails cannot be scheduled.`);
      if (!child.sendSurvey?.email) throw new ApiError('Email is not enabled for this market. Turn it on under Schedule → Panel launch → Send Survey.');
      const template = survey.emailTemplates.find((t) => t.id === data.templateId && t.code === code);
      if (!template) throw new ApiError('Choose a template.', { field: 'templateId' });
      if (!template.active) throw new ApiError(`Template "${template.name}" is inactive.`, { field: 'templateId' });
      const sendAt = new Date(data.sendAt);
      if (Number.isNaN(sendAt.getTime())) throw new ApiError('Choose a send date and time.', { field: 'sendAt' });
      if (sendAt.getTime() <= Date.now()) throw new ApiError('Send time must be in the future.', { field: 'sendAt' });
      const audience = data.audience === 'limit' ? 'limit' : 'all';
      const limit = audience === 'limit' ? Number(data.limit) : null;
      if (audience === 'limit' && (!Number.isInteger(limit) || limit < 1)) {
        throw new ApiError('Invite limit must be a whole number of at least 1.', { field: 'limit' });
      }
      const fields = { templateId: template.id, templateName: template.name, sendAt: sendAt.toISOString(), audience, limit };
      const target = `${childNameOf(survey, child)} / Email "${template.name}"`;
      let entry;
      if (data.id) {
        entry = survey.emailSchedules.find((e) => e.id === data.id && e.code === code);
        if (!entry) throw new ApiError('Scheduled email not found. It may have been removed.', { status: 404 });
        if (!isPending(entry)) throw new ApiError('Only emails that are still scheduled can be edited.', { status: 409 });
        const prev = scheduleView(entry);
        Object.assign(entry, fields);
        const changes = diff(SCHEDULE_LABELS, prev, scheduleView(entry));
        if (changes.length) log(survey, { who, action: 'update', target, code, changes });
      } else {
        entry = { id: uuid(), code, ...fields, status: 'Scheduled', createdAt: new Date().toISOString(), createdBy: who };
        survey.emailSchedules.push(entry);
        log(survey, { who, action: 'create', target: `${target} (sends ${formatDateTime(entry.sendAt)})`, code });
      }
      persist();
      return clone(entry);
    }),

  cancelEmailSchedule: (surveyId, scheduleId, who) =>
    request((state) => {
      const survey = findSurvey(state, surveyId);
      const entry = survey.emailSchedules.find((e) => e.id === scheduleId);
      if (!entry) throw new ApiError('Scheduled email not found. It may have been removed.', { status: 404 });
      if (!isPending(entry)) throw new ApiError('This email was already sent or cancelled.', { status: 409 });
      entry.status = 'Cancelled';
      entry.cancelledAt = new Date().toISOString();
      const child = survey.children.find((c) => c.code === entry.code);
      log(survey, {
        who,
        action: 'status_change',
        target: `${child ? childNameOf(survey, child) : survey.projectName} / Email "${entry.templateName}"`,
        code: entry.code,
        changes: [{ field: 'Email Status', from: 'Scheduled', to: 'Cancelled' }],
      });
      persist();
      return true;
    }),
};

// Respondent-facing entry link for a test user (identifier placeholder replaced with the user id).
export const testLinkFor = (survey, child, userId) => {
  const base = child.useUniqueLinks && child.testLinks.length ? child.testLinks[0] : child.testUrl;
  if (!base) return '';
  return base.replace(/\{userid\}|\{respondent_id\}/gi, userId);
};
