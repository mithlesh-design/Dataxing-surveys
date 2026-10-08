import {
  CLIENTS,
  DEFAULT_DISCLAIMER,
  DESCRIPTIONS,
  PARTNER_DIRECTORY,
  PM_NAMES,
  PRESCREEN_QUESTIONS,
  isPanelCountry,
} from '../data/constants';
import { toYmd } from '../utils/format';

// Deterministic PRNG so the demo data is identical on every machine.
const mulberry32 = (seed) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const seededUuid = (rand) =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(rand() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const MARKET_POOL = ['IN', 'IN', 'MY', 'SG', 'TH', 'NL', 'US', 'UK', 'JP', 'PH', 'AU', 'DE', 'FR', 'AE', 'ID'];

export const newChild = (code, overrides = {}) => ({
  id: overrides.id,
  code,
  suffix: '',
  clientQuota: 0,
  status: 'Test',
  smsName: '',
  preScreen: false,
  preScreenQuestionIds: [],
  pointAllocation: 'Manual',
  dxQuotaEnabled: false,
  dxQuota: 0,
  sendSurvey: { email: false, sms: false, whatsapp: false },
  completePoints: 0,
  terminatePoints: 2,
  overQuotaPoints: 2,
  qualityTerminatePoints: 0,
  disclaimer: DEFAULT_DISCLAIMER,
  verisoul: false,
  useUniqueLinks: false,
  liveLinks: [],
  testLinks: [],
  liveLinksFile: '',
  testLinksFile: '',
  testUrl: '',
  liveUrl: '',
  ...overrides,
});

export const buildSeed = () => {
  const rand = mulberry32(20261008);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
  const now = new Date();
  now.setSeconds(0, 0);
  const surveys = [];
  const takenUnique = new Set();

  for (let i = 0; i < 34; i += 1) {
    const number = 7191 - i;
    const createdAt = new Date(now.getTime() - i * 13.5 * 3600 * 1000 - int(0, 300) * 60000);
    const start = new Date(createdAt);
    const end = new Date(start.getTime() + int(20, 75) * 86400000);
    const pmName = pick(PM_NAMES);
    let surveyUniqueId;
    do surveyUniqueId = String(int(100000, 999999));
    while (takenUnique.has(surveyUniqueId));
    takenUnique.add(surveyUniqueId);

    // Status mix skewed towards recent surveys being Test and older ones Live/End.
    const roll = rand();
    let status;
    if (i < 4) status = roll < 0.6 ? 'Test' : 'Live';
    else if (i > 26) status = roll < 0.6 ? 'End' : 'Ids Awaited';
    else status = roll < 0.45 ? 'Live' : roll < 0.65 ? 'Test' : roll < 0.8 ? 'On Hold' : 'Ids Awaited';

    const codes = [];
    const marketCount = rand() < 0.55 ? 1 : rand() < 0.75 ? 2 : 3;
    while (codes.length < marketCount) {
      const c = pick(MARKET_POOL);
      if (!codes.includes(c)) codes.push(c);
    }

    const projectName = `${'DXD-'}${number}${rand() < 0.1 ? ` W${int(2, 5)}` : ''}`;
    const id = seededUuid(rand);
    const loiMinutes = pick([10, 12, 15, 15, 20, 25]);

    const children = codes.map((code) => {
      const panel = isPanelCountry(code);
      const childStatus = status === 'Live' && rand() < 0.2 ? 'On Hold' : status;
      const gid = seededUuid(rand).replace(/-/g, '').slice(0, 24);
      return newChild(code, {
        id: seededUuid(rand),
        clientQuota: pick([50, 100, 150, 200, 300, 500, 1000]),
        status: childStatus,
        smsName: panel ? `${projectName}_${code}`.slice(0, 30) : '',
        completePoints: panel ? pick([25, 35, 50, 75]) : 0,
        sendSurvey: panel ? { email: true, sms: rand() < 0.5, whatsapp: rand() < 0.4 } : { email: false, sms: false, whatsapp: false },
        pointAllocation: panel && rand() < 0.3 ? 'Auto' : 'Manual',
        testUrl: `https://client-router.example.com/start?gid=${gid}&ids={userid}&mode=test`,
        liveUrl: `https://client-router.example.com/start?gid=${gid}&ids={userid}`,
      });
    });

    const partners = [];
    if (status !== 'Test' || rand() < 0.3) {
      const partnerCount = int(0, 4);
      const used = new Set();
      for (let p = 0; p < partnerCount; p += 1) {
        const dir = pick(PARTNER_DIRECTORY);
        if (used.has(dir.id)) continue;
        used.add(dir.id);
        partners.push({
          id: seededUuid(rand),
          partnerId: dir.id,
          name: dir.name,
          completedUrl: dir.completedUrl,
          quotaFullUrl: dir.quotaFullUrl,
          terminateUrl: dir.terminateUrl,
          qualityTerminateUrl: dir.qualityTerminateUrl,
          callbackUrl: '',
          quota: pick([100, 200, 300, 500]),
          vendorCpi: pick(['', '1.5', '2', '2.5']),
          prescreenVisibility: false,
          prescreenQuestionIds: [],
          markets: 'all',
          verisoul: false,
          status: 'Live',
          createdAt: new Date(createdAt.getTime() + 3600000).toISOString(),
        });
      }
    }

    // Hit log
    const hits = [];
    const testUsers = [];
    const elapsed = Math.max(1, now.getTime() - createdAt.getTime());
    children.forEach((child) => {
      const testHits = int(0, 4);
      for (let h = 0; h < testHits; h += 1) {
        const ts = createdAt.getTime() + Math.floor(rand() * Math.min(elapsed, 4 * 3600000));
        const outcome = pick(['C', 'T', 'O', 'D']);
        hits.push([ts, child.code, 'T', outcome, null, outcome === 'C' ? int(5, 25) * 60 : 0]);
        testUsers.push({
          id: seededUuid(rand),
          userId: seededUuid(rand),
          code: child.code,
          status: { C: 'Completed', T: 'Terminated', O: 'Over Quota', D: 'pending' }[outcome],
          startedAt: new Date(ts).toISOString(),
        });
      }
      if (['Live', 'On Hold', 'Ids Awaited', 'End'].includes(child.status)) {
        const liveHits = int(5, 220);
        for (let h = 0; h < liveHits; h += 1) {
          const ts = createdAt.getTime() + Math.floor(rand() * elapsed);
          const r = rand();
          const outcome = r < 0.12 ? 'C' : r < 0.62 ? 'T' : r < 0.75 ? 'O' : r < 0.83 ? 'Q' : r < 0.86 ? 'P' : r < 0.88 ? 'V' : 'D';
          const partner = partners.length ? partners[Math.floor(rand() * partners.length)].id : null;
          hits.push([ts, child.code, 'L', outcome, partner, outcome === 'C' ? Math.round((loiMinutes * 0.6 + rand() * loiMinutes) * 60) : 0]);
        }
      }
    });
    hits.sort((a, b) => a[0] - b[0]);

    const changeLog = [
      {
        id: seededUuid(rand),
        at: createdAt.toISOString(),
        who: pmName,
        action: 'create',
        target: projectName,
      },
    ];
    if (status !== 'Test') {
      changeLog.push({
        id: seededUuid(rand),
        at: new Date(createdAt.getTime() + 2 * 3600000).toISOString(),
        who: pmName,
        action: 'status_change',
        target: projectName,
        changes: [{ field: 'Survey Status', from: 'Test', to: status }],
      });
    }
    if (children[0].completePoints) {
      changeLog.push({
        id: seededUuid(rand),
        at: new Date(createdAt.getTime() + 3600000).toISOString(),
        who: pmName,
        action: 'update',
        target: projectName,
        changes: [
          { field: 'Complete Points', from: '0', to: String(children[0].completePoints) },
          { field: 'Terminate Points', from: '0', to: '2' },
        ],
      });
    }

    const prescreenChild = children.find((c) => isPanelCountry(c.code));
    if (prescreenChild && rand() < 0.35) {
      prescreenChild.preScreen = true;
      prescreenChild.preScreenQuestionIds = [pick(PRESCREEN_QUESTIONS).id];
    }

    surveys.push({
      id,
      surveyUniqueId,
      projectName,
      projectNumber: String(number),
      validateStartEndIp: true,
      validateCountry: true,
      devices: { mobile: true, desktop: true, tablet: rand() < 0.8 },
      description: pick(DESCRIPTIONS),
      pmName,
      status,
      client: pick(CLIENTS),
      clientIr: String(pick([10, 15, 20, 25, 30, 40, 50, 70])),
      surveyLength: String(loiMinutes),
      speederLimit: String(pick([0, 0, 3, 4, 5])),
      startDate: toYmd(start),
      endDate: toYmd(end),
      costPerInterview: String(pick([1.5, 2, 2.5, 3, 4, 6])),
      currency: 'USD',
      excludeSurveys: [],
      surveyUrlIdentifier: 'id',
      ipUnique: false,
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
      children,
      partners,
      hits,
      testUsers,
      changeLog,
    });
  }
  return surveys;
};
