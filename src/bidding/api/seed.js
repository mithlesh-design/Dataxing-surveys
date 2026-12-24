// Demo data for the Bidding module: bid emails received at the sales inbox, plus a few emails still
// waiting in the inbox that "Sync Emails" pulls in. Times are relative to the moment the demo data is created.
// Client, contact and PM names are fictional placeholders.
import { countryName } from '../../data/constants';
import { ROLES } from '../../data/users';
import { ALL_DEVICES, BASE_CURRENCY, BID_STATUS, BIDS_INBOX, BIDS_INBOX_NAME, LOST_REASONS, PASS_REASONS } from '../constants';
import { DEFAULT_RATE_CARD } from '../rateCards';
import { DEFAULT_INCLUDE, newCustomRow, newMarket, newTargetGroup, segmentGroups } from '../specs';
import { buildQuoteSubject } from '../quoteEmail';
import { ackDuration, acknowledgementEmail } from '../acknowledgement';
import { closingEmail, followUpEmail } from '../reply';

const SECOND = 1000;
const MIN = 60 * SECOND;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const KB = 1024;

const contact = (name, company) => {
  const domain = `${company.toLowerCase().replace(/[^a-z0-9]+/g, '')}.example.com`;
  return { name, email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@${domain}`, domain };
};

const signature = (name, role, company) => `${name}\n${role}, ${company}`;

/*
 * Each entry: client, contact person, segments, assignee, subject, brief, attachments, cc,
 * and for older bids the follow-up (status, specs, replies, order).
 * specs: target groups with LOI / IR and their markets as [code, N] or [code, N, manual CPI], and optionally their
 * own segments and an overall N; rows: custom matrix rows with one value per target group.
 * clientReply: a reply that is still on its way and reaches the inbox shortly after the demo data is created.
 * acknowledged: an acknowledgement sent `after` the bid arrived, committing to an update within `amount` `unit`.
 * studyType: the bid's Study Type (an ORDER_TYPES code); special: special requirements ('fc' / 'et').
 * decline: { after, template: true } sends the Lost / Pass email (Template_DX) for the bid's reason.
 * seedPost (on order): post-order history the API adds once the order is priced (change, revision, closure).
 */
const BIDS = [
  {
    key: 'bid-001',
    studyType: 'SAMPLE_ONLY',
    client: 'Pinnacle Panel Group',
    person: ['Rachel Adams', 'Project Manager'],
    segments: ['B2C'],
    assignedTo: 'Vishal',
    ago: 40 * MIN,
    subject: 'RFQ: US grocery shoppers 18+, N=500, LOI 15',
    cc: ['bids'],
    body: `Hi DataXing team,

We have a new study for a CPG client and would like your best CPI and feasibility.

Target: US adults 18+, primary grocery shoppers
Sample: N=500 completes, nat rep on age and gender
LOI: 15 minutes (online, mobile friendly)
Expected IR: around 40%
Field: start Monday, 7 days in field

Please share CPI, feasibility and any quota concerns by end of day.

Thanks,`,
    attachments: [{ name: 'Questionnaire_draft_v2.docx', size: 86 * KB }],
    status: BID_STATUS.IN_PROGRESS,
    acknowledged: { after: 10 * MIN, amount: 2, unit: 'hours' },
    specs: [{ label: 'US grocery shoppers', loi: 15, ir: 40, markets: [['US', 500]] }],
  },
  {
    key: 'bid-002',
    studyType: 'SURVEY_PROGRAMMING',
    targeting: 'our verified B2B panel, with job titles checked against LinkedIn profiles',
    client: 'Redwood Intelligence',
    person: ['Daniel Brooks', 'Research Director'],
    segments: ['B2B'],
    assignedTo: 'Vishal',
    ago: 14 * HOUR,
    subject: 'Bid request: IT decision makers – UK & Germany',
    cc: [],
    body: `Hello,

Could you quote for the B2B study below?

Audience: IT decision makers (final say or influence on IT purchases), companies with 250+ employees
Markets and sample: UK N=150, Germany N=100
LOI: 20 minutes
Estimated IR: 15%
Field: 10 days, soft launch first

Screener attached. Please also confirm whether you can provide job title verification.

Best regards,`,
    attachments: [{ name: 'Screener_ITDM.pdf', size: 142 * KB }],
    status: BID_STATUS.IN_PROGRESS,
    specs: [{ label: 'IT decision makers', loi: 20, ir: 15, markets: [['UK', 150], ['DE', 100]] }],
  },
  {
    key: 'bid-003',
    studyType: 'FULL_SERVICE',
    client: 'Keystone Surveys',
    person: ['Meera Shah', 'Senior Account Manager'],
    segments: ['Other'],
    assignedTo: 'Gagan',
    ago: DAY + 4 * HOUR,
    subject: 'Quote needed: US oncologists (HCP), N=60',
    cc: ['projects'],
    body: `Hi team,

We need a quote for a healthcare study with practising oncologists in the US.

Sample: N=60 completes
LOI: 20 minutes
IR among HCPs: around 5%
Honoraria to be included in your CPI.

Please let us know feasibility and CPI.

Kind regards,`,
    attachments: [
      { name: 'HCP_Screener_Oncology.docx', size: 64 * KB },
      { name: 'Study_timeline.xlsx', size: 22 * KB },
    ],
    status: BID_STATUS.SUBMITTED,
    quotedAfter: 3 * HOUR,
    specs: [{ label: 'US oncologists', loi: 20, ir: 5, markets: [['US', 60, 85]] }],
    rows: [{ type: 'text', label: 'Honoraria', values: ['Included in CPI'] }],
    reply: 'Thank you for the opportunity. We can support this study with our verified HCP panel.',
    clientReply: {
      after: 45 * SECOND,
      body: `Hi Gagan,

Thanks for the quote. The CPI works for us.

Could you confirm how soon you can start, and whether the timeline holds if we add 15 completes from Canada?

Kind regards,`,
    },
  },
  {
    key: 'bid-004',
    studyType: 'SAMPLE_ONLY',
    special: ['fc'],
    client: 'Horizon Consumer Studies',
    person: ['Arjun Kapoor', 'Field Manager'],
    segments: ['B2C'],
    assignedTo: 'Gagan',
    ago: 3 * DAY,
    subject: 'Feasibility & CPI: India smartphone owners 18–35',
    cc: [],
    body: `Hi,

Please share feasibility and CPI for the following:

Audience: smartphone owners in India, two age groups (18–24 and 25–35)
Sample: N=300 per age group
LOI: 10 minutes
IR: 55–60%

We would like to field this week.

Regards,`,
    attachments: [],
    status: BID_STATUS.ORDERED,
    quotedAfter: 2 * HOUR,
    specs: [
      { label: 'Smartphone owners 18–24', loi: 10, ir: 60, markets: [['IN', 300]] },
      { label: 'Smartphone owners 25–35', loi: 10, ir: 55, markets: [['IN', 300]] },
    ],
    reply: 'Thanks for reaching out. Both age groups are feasible within your timeline.',
    order: { orderType: 'SAMPLE_ONLY', pmName: '', after: 20 * HOUR },
  },
  {
    key: 'bid-005',
    studyType: 'SAMPLE_ONLY',
    client: 'Apex Insights',
    person: ['Laura Chen', 'Procurement Lead'],
    segments: ['B2B'],
    assignedTo: 'Vishal',
    ago: 5 * DAY,
    subject: 'Bid: SMB owners (1–49 employees), US & Canada',
    cc: ['research'],
    body: `Hello DataXing,

We are collecting bids for a small business study.

Audience: owners or co-owners of businesses with 1–49 employees
Sample: US N=200, Canada N=100
LOI: 12 minutes
IR: 25%

Please send your best CPI by Thursday.

Thank you,`,
    attachments: [{ name: 'SMB_study_brief.pdf', size: 210 * KB }],
    status: BID_STATUS.CLOSED,
    statusReason: 'Lower CPI',
    quotedAfter: 5 * HOUR,
    specs: [{ label: 'SMB owners (1–49 employees)', loi: 12, ir: 25, markets: [['US', 200], ['CA', 100]] }],
    rows: [{ type: 'discountPercent', label: 'Volume discount', values: ['5'] }],
    reply: 'Thank you for including us. Please find our quote below.',
    followUp: {
      after: 2 * DAY,
      body: `Hi,

Thanks for the quick turnaround. We have decided to go with another vendor who came in at a lower CPI this time.

We will keep you in mind for future studies.

Best,`,
    },
  },
  {
    key: 'bid-006',
    studyType: 'SAMPLE_ONLY',
    client: 'Northwind Research',
    person: ['Tom Wilson', 'Project Lead'],
    segments: ['Other'],
    assignedTo: 'Gagan',
    ago: 6 * DAY,
    subject: 'RFQ: Parents of children with type 1 diabetes, UK',
    cc: [],
    body: `Hi,

Do you have reach for parents of children (under 12) diagnosed with type 1 diabetes in the UK?

Sample: N=150
LOI: 25 minutes
IR: under 1%

Please advise on feasibility and cost.

Thanks,`,
    attachments: [],
    status: BID_STATUS.CLOSED,
    statusReason: 'Market/Audience Group',
    specs: null,
    decline: { after: 6 * HOUR, template: true },
  },
  {
    key: 'bid-007',
    client: 'Meridian Sampling',
    person: ['Sophie Martin', 'Sampling Manager'],
    segments: ['B2C'],
    assignedTo: '',
    ago: 20 * MIN,
    subject: 'Pricing request: US auto intenders (next 12 months), N=300',
    cc: [],
    body: `Hi there,

Looking for pricing on US adults who plan to buy or lease a new car in the next 12 months.

Sample: N=300
LOI: 18 minutes
IR: 20%
Quotas: 50/50 gender, age 25–54

Thanks in advance,`,
    attachments: [{ name: 'Auto_intenders_quotas.xlsx', size: 31 * KB }],
    status: BID_STATUS.IN_PROGRESS,
    specs: null,
  },
  {
    key: 'bid-008',
    studyType: 'SURVEY_PROGRAMMING',
    client: 'BlueOrbit Research',
    person: ['Kenji Watanabe', 'Regional Director APAC'],
    segments: ['B2B'],
    assignedTo: 'Vishal',
    ago: 2 * DAY,
    subject: 'Quick quote: HR decision makers – India & Singapore',
    cc: ['apac.ops'],
    body: `Hello,

Can you send a quick quote for HR decision makers?

Markets: India N=100, Singapore N=50
LOI: 15 minutes
IR: 30%

Client is ready to commission today.

Thanks,`,
    attachments: [],
    status: BID_STATUS.ORDERED,
    quotedAfter: 90 * MIN,
    specs: [{ label: 'HR decision makers', loi: 15, ir: 30, markets: [['IN', 100], ['SG', 50]] }],
    devices: ['desktop'],
    reply: 'Thank you. Please find our quote for both markets below.',
    order: {
      orderType: 'SURVEY_PROGRAMMING',
      cpiFactor: 0.95,
      gm: 34,
      pmName: 'Priya Nair',
      after: 4 * HOUR,
      assignAfter: 2 * HOUR,
      // The PM widened the device criteria and asked Sales to confirm the CPI.
      seedPost: {
        change: {
          after: 30 * HOUR,
          fields: { devices: ['desktop', 'mobile'] },
          note: 'The client now accepts mobile completes',
          salesRequest: 'The client asked to allow mobile completes. Can you confirm the CPI holds for mobile?',
        },
      },
    },
  },
  {
    key: 'bid-009',
    studyType: 'SAMPLE_ONLY',
    special: ['et'],
    client: 'Summit Health Research',
    person: ['Elena Rossi', 'Senior Project Manager'],
    segments: ['B2B', 'B2C'],
    assignedTo: 'Gagan',
    ago: 20 * HOUR,
    subject: 'RFQ: Diabetes study – patients (N=1,000) and nurses, US / UK / Germany',
    cc: [],
    body: `Hi team,

Please quote for a two-audience diabetes study.

1. Patients diagnosed with type 2 diabetes: overall N=1,000 (US 500, UK 300, Germany 200), IR 30%
2. Registered nurses in diabetes care: overall N=150 (US 100, UK 50), IR 8%

LOI: 15 minutes for both audiences.

Kind regards,`,
    attachments: [{ name: 'Diabetes_study_brief.pdf', size: 118 * KB }],
    status: BID_STATUS.ORDERED,
    quotedAfter: 3 * HOUR,
    specs: [
      { label: 'Type 2 diabetes patients', segments: ['B2C'], loi: 15, ir: 30, overallN: 1000, markets: [['US', 500], ['UK', 300], ['DE', 200]] },
      { label: 'Diabetes care nurses', segments: ['B2B'], loi: 15, ir: 8, overallN: 150, markets: [['US', 100], ['UK', 50]] },
    ],
    reply: 'Thank you for the details. Both audiences are feasible in all markets.',
    order: { orderType: 'SAMPLE_ONLY', gm: 38, pmName: '', after: 17 * HOUR },
    notes: [{ after: 18 * HOUR, who: 'Gagan', text: 'The client may add a Canada boost for the patients later. Keep the nurse quotas tight: they are the hard part.' }],
  },
  {
    key: 'bid-010',
    studyType: 'FULL_SERVICE',
    client: 'Saffron Insights',
    person: ['Vikram Rao', 'Insights Director'],
    segments: ['B2C'],
    assignedTo: 'Vishal',
    ago: 22 * HOUR,
    subject: 'Quote: Online grocery users, India, N=400 (billing in INR)',
    cc: [],
    body: `Hello,

We would like to field an online grocery study in India.

Sample: N=400, users of quick-commerce apps in the last 3 months
LOI: 12 minutes
IR: 45%

Please raise the order in INR.

Regards,`,
    attachments: [],
    status: BID_STATUS.ORDERED,
    quotedAfter: 2 * HOUR,
    specs: [{ label: 'Online grocery users', loi: 12, ir: 45, markets: [['IN', 400]] }],
    devices: ['tablet', 'mobile'],
    reply: 'Thank you for reaching out. Please find our quote below; we can bill in INR.',
    order: {
      orderType: 'FULL_SERVICE',
      currency: 'INR',
      fxRate: '85',
      gm: 41,
      pmName: 'Priya Nair',
      after: 14 * HOUR,
      assignAfter: 25 * MIN,
      // The final allocation raised N from 400 to 500: waiting for a Manager / TL to approve the new value.
      seedPost: { revision: { after: 5 * HOUR, factor: 1.25, reason: 'Final allocation from the client: N 400 → 500' } },
    },
  },
];

// Emails still waiting in the inbox; "Sync Emails" turns them into bids, or adds them to the thread they answer.
// The first sync brings a reply on an existing thread (with revised specs), a new request and a possible duplicate;
// the second a revised brief on a bid that was passed, and a request with the client's own cost table.
const INBOX = [
  {
    // A reply on bid-002's thread (same subject, same sender): it must not become a new bid.
    client: 'Redwood Intelligence',
    person: ['Daniel Brooks', 'Research Director'],
    segments: ['B2B'],
    subject: 'RE: Bid request: IT decision makers – UK & Germany',
    body: `Hi Vishal,

Thanks for picking this up. The client has revised the scope: please add France N=100 for the same audience, and the LOI is now 18 minutes.

Everything else stays the same. Could you update the quote on this thread?

Best regards,`,
    attachments: [{ name: 'Screener_ITDM_v2.pdf', size: 151 * KB }],
  },
  {
    client: 'Fieldstone MR',
    person: ['Hannah Lee', 'Research Executive'],
    segments: ['B2C'],
    subject: 'RFQ: Dog owners – US & UK, N=400',
    body: `Hi DataXing,

Please quote for dog owners (primary decision maker for pet food) in the US (N=250) and UK (N=150).

LOI: 12 minutes
IR: 35%

Thanks,`,
    attachments: [{ name: 'Pet_food_screener.docx', size: 48 * KB }],
  },
  {
    // The same opportunity as bid-007, sent again by a colleague with another subject: a possible duplicate.
    client: 'Meridian Sampling',
    person: ['James Carter', 'Account Director'],
    segments: ['B2C'],
    subject: 'Quote: US auto intenders, N=300 (new car, next 12 months)',
    body: `Hi,

Sophie may have sent this already: we need pricing on US adults planning to buy or lease a new car in the next 12 months.

Sample: N=300
LOI: 18 minutes
IR: 20%

Thanks,`,
    attachments: [],
  },
  {
    // The client revised the targeting of bid-006 after it was passed: the bid can be reopened.
    client: 'Northwind Research',
    person: ['Tom Wilson', 'Project Lead'],
    segments: ['Other'],
    subject: 'RE: RFQ: Parents of children with type 1 diabetes, UK',
    body: `Hi Gagan,

Understood. We have revised the targeting with our client: parents of children under 16 with type 1 or type 2 diabetes, UK, N=100, LOI 20 minutes, IR around 3%.

Would this be feasible now?

Thanks,`,
    attachments: [],
  },
  {
    // The client's own cost table, in the email: the Specs tab can import it.
    client: 'Vantage Point Research',
    person: ['Olivia Grant', 'Research Manager'],
    segments: ['B2C'],
    subject: 'RFQ: Gen pop 18+, US / UK / France – cost table below',
    body: `Hello DataXing,

Please fill in your CPI in our table below and send it back.

Country | Audience | Sample size | LOI (min) | IR (%) | CPI (USD)
USA | Gen pop 18+ | 400 | 10 | 70 |
United Kingdom | Gen pop 18+ | 300 | 10 | 65 |
France | Gen pop 18+ | 200 | 10 | 60 |

Field time: 5 days.

Regards,`,
    html: `<p>Hello DataXing,</p><p>Please fill in your CPI in our table below and send it back.</p>
<table border="1" cellpadding="6" style="border-collapse:collapse">
<tr><th>Country</th><th>Audience</th><th>Sample size</th><th>LOI (min)</th><th>IR (%)</th><th>CPI (USD)</th></tr>
<tr><td>USA</td><td rowspan="3">Gen pop 18+</td><td>400</td><td rowspan="3">10</td><td>70</td><td></td></tr>
<tr><td>United Kingdom</td><td>300</td><td>65</td><td></td></tr>
<tr><td>France</td><td>200</td><td>60</td><td></td></tr>
</table>
<p>Field time: 5 days.</p><p>Regards,</p>`,
    attachments: [{ name: 'Vantage_cost_table.xlsx', size: 18 * KB }],
  },
  {
    client: 'Cobalt Analytics',
    person: ['Yuki Tanaka', 'Senior Researcher'],
    segments: ['B2B'],
    subject: 'Bid request: Finance decision makers, Japan (N=80)',
    body: `Hello,

We need CFOs / finance directors at Japanese companies with 500+ employees.

Sample: N=80
LOI: 20 minutes
IR: 10%

Please share CPI and feasibility.

Regards,`,
    attachments: [],
  },
  {
    client: 'Lumen Field Services',
    person: ['Grace Ramos', 'Project Coordinator'],
    segments: ['Other'],
    subject: 'Quote: Registered nurses, Philippines, N=100',
    body: `Hi,

Could you check feasibility for registered nurses currently practising in the Philippines?

Sample: N=100
LOI: 15 minutes
IR: 8%

Thank you,`,
    attachments: [],
  },
];

export const inboundMessage = ({ client, person, subject, body, html, attachments = [], cc = [], at }) => {
  const [name, role] = person;
  const from = contact(name, client);
  return {
    id: `${at}-${from.email}`,
    direction: 'in',
    from: { name: from.name, email: from.email },
    to: [BIDS_INBOX],
    cc: cc.map((local) => `${local}@${from.domain}`),
    at,
    subject,
    body: `${body}\n${signature(name, role, client)}`,
    ...(html ? { html: `${html}<p>${name}<br>${role}, ${client}</p>` } : {}),
    attachments,
  };
};

// What a client answers in the demo after a quote has been sent.
export const DEMO_REPLY = `Hi,

Thank you for the quote. We are reviewing it with our client.

Could you confirm that the feasibility and CPI hold if we start next week?

Regards,`;

const outboundMessage = ({ to, cc = [], subject, body, at, sentBy }) => ({
  id: `${at}-out`,
  direction: 'out',
  from: { name: BIDS_INBOX_NAME, email: BIDS_INBOX },
  to,
  cc,
  at,
  subject,
  body,
  attachments: [],
  sentBy,
});

export const inboxSeed = () => INBOX.map((e) => ({ ...e }));

// Specs in the stored shape (see specs.js) from a seed entry.
const seedSpecs = (d) => {
  const rows = (d.rows || []).map((r) => ({ ...newCustomRow(r.type), label: r.label }));
  const columns = d.specs
    ? d.specs.map((s, i) =>
        newTargetGroup(i + 1, {
          label: s.label,
          segments: s.segments || d.segments,
          // The client's own split per market is kept; "Overall N" is for an even split.
          overallN: s.splitN ? String(s.overallN) : '',
          useOverallN: Boolean(s.splitN),
          loi: String(s.loi),
          ir: String(s.ir),
          markets: s.markets.map(([code, n, cpi]) => newMarket(code, { n: String(n), ...(cpi ? { cpi: String(cpi), cpiManual: true } : {}) })),
          custom: Object.fromEntries(rows.map((r, j) => [r.id, String(d.rows[j].values?.[i] ?? '')])),
        }),
      )
    : segmentGroups(d.segments, rows);
  // A bid ordered in another currency was priced in it on the Specs tab.
  const currency = { currency: d.order?.currency || BASE_CURRENCY, currencyOther: '', fxRate: d.order?.fxRate || '' };
  return {
    rateCardId: DEFAULT_RATE_CARD,
    include: { ...DEFAULT_INCLUDE },
    rows,
    columns,
    devices: d.devices || [...ALL_DEVICES],
    special: d.special || [],
    specialOther: '',
    targetingApproach: d.targeting || '',
    ...currency,
  };
};

// Post-order history of a seeded order, with times relative to when the order was raised (see biddingApi.freshDb).
const seedPost = (post, orderAt, iso) => {
  if (!post) return null;
  const out = {};
  if (post.change) {
    const at = iso(orderAt + post.change.after);
    out.change = {
      at,
      fields: post.change.fields,
      note: post.change.note,
      salesRequest: post.change.salesRequest ? { status: 'open', message: post.change.salesRequest, at, by: '', reply: '', repliedBy: '', repliedAt: null } : null,
    };
  }
  if (post.revision) out.revision = { at: iso(orderAt + post.revision.after), factor: post.revision.factor, reason: post.revision.reason };
  if (post.closure) out.closure = { at: iso(orderAt + post.closure.after), factor: post.closure.factor, note: post.closure.note || '' };
  return out;
};

// ---------- history: older bids for the follow-up tracker, the CPI / IR references and the reports ----------

const HISTORY_CLIENTS = [
  ['Pinnacle Panel Group', 'Rachel Adams', 'Project Manager'],
  ['Redwood Intelligence', 'Daniel Brooks', 'Research Director'],
  ['Keystone Surveys', 'Meera Shah', 'Senior Account Manager'],
  ['Horizon Consumer Studies', 'Arjun Kapoor', 'Field Manager'],
  ['Apex Insights', 'Laura Chen', 'Procurement Lead'],
  ['BlueOrbit Research', 'Kenji Watanabe', 'Regional Director APAC'],
  ['Summit Health Research', 'Elena Rossi', 'Senior Project Manager'],
  ['Saffron Insights', 'Vikram Rao', 'Insights Director'],
  ['Northwind Research', 'Tom Wilson', 'Project Lead'],
  ['Crescent Market Labs', 'Nadia Hussain', 'Research Manager'],
  ['Atlas Fieldwork', 'Peter Novak', 'Operations Lead'],
];

const HISTORY_AUDIENCES = [
  { label: 'Gen pop 18+', segments: ['B2C'], loi: 10, ir: 70, studyType: 'SAMPLE_ONLY' },
  { label: 'Primary grocery shoppers', segments: ['B2C'], loi: 15, ir: 40, studyType: 'SAMPLE_ONLY' },
  { label: 'IT decision makers', segments: ['B2B'], loi: 20, ir: 15, studyType: 'SURVEY_PROGRAMMING' },
  { label: 'HR decision makers', segments: ['B2B'], loi: 15, ir: 30, studyType: 'SAMPLE_ONLY' },
  { label: 'Small business owners', segments: ['B2B'], loi: 12, ir: 25, studyType: 'FULL_SERVICE' },
  { label: 'Gamers 16–34', segments: ['B2C'], loi: 12, ir: 35, studyType: 'SURVEY_PROGRAMMING' },
  { label: 'Healthcare professionals', segments: ['Other'], loi: 20, ir: 8, studyType: 'FULL_SERVICE' },
  { label: 'Streaming subscribers', segments: ['B2C'], loi: 10, ir: 55, studyType: 'DATA_PROCESSING' },
  { label: 'Frequent travellers', segments: ['B2C'], loi: 15, ir: 30, studyType: 'SAMPLE_ONLY' },
];

const HISTORY_MARKETS = [['US'], ['UK'], ['US', 'UK'], ['DE', 'FR'], ['IN'], ['US', 'CA'], ['AU'], ['JP'], ['SG', 'IN'], ['BR', 'MX']];

// What happened to each older bid, oldest last.
const HISTORY_OUTCOMES = [
  'ordered', 'lost', 'ordered', 'submitted', 'passed', 'ordered', 'feedback', 'lost', 'ordered', 'ordered',
  'submitted', 'passed', 'ordered', 'lost', 'feedback', 'ordered', 'inProgress', 'ordered', 'lost', 'submitted',
  'ordered', 'passed', 'feedback', 'ordered', 'lost', 'ordered', 'submitted', 'passed', 'ordered', 'lost',
];

const HISTORY_PMS = ['Priya Nair', 'Aarav Mehta', 'Rohit Verma', 'Priya Nair', 'Aarav Mehta'];
const HISTORY_OWNERS = ['Vishal', 'Gagan', 'Vishal', 'Gagan', 'Gagan'];

// About 30 older bids (deterministic): orders with GM, closures (two of them off the approved value), lost and
// passed bids with their reasons, and quotes still waiting for the client's feedback.
const historyBids = () => {
  let lost = 0;
  let passed = 0;
  let ordered = 0;
  return HISTORY_OUTCOMES.map((outcome, i) => {
    const [client, name, role] = HISTORY_CLIENTS[(i * 5) % HISTORY_CLIENTS.length];
    const audience = HISTORY_AUDIENCES[(i * 4 + 1) % HISTORY_AUDIENCES.length];
    const codes = HISTORY_MARKETS[(i * 3) % HISTORY_MARKETS.length];
    const markets = codes.map((code, j) => [code, 100 + ((i * 7 + j * 3) % 8) * 50]);
    const total = markets.reduce((sum, [, n]) => sum + n, 0);
    const names = codes.map(countryName).join(' & ');
    const subject = [
      `RFQ: ${audience.label} – ${names}, N=${total}`,
      `Quote request: ${audience.label}, ${codes.join(' / ')}`,
      `Bid: ${audience.label} (${codes.join(', ')}), LOI ${audience.loi}`,
    ][i % 3];
    const recent = outcome === 'submitted' || outcome === 'feedback';
    const ago = outcome === 'inProgress' ? 2 * DAY + 3 * HOUR : recent ? (3 + (i % 6) * 2) * DAY : (12 + Math.round(i * 2.7)) * DAY;
    const quotedAfter = (1 + ((i * 11) % 30)) * HOUR;
    const d = {
      key: `bid-h${String(i + 1).padStart(2, '0')}`,
      client,
      person: [name, role],
      segments: audience.segments,
      assignedTo: HISTORY_OWNERS[i % HISTORY_OWNERS.length],
      ago,
      subject,
      cc: [],
      body: `Hi,\n\nPlease quote for ${audience.label.toLowerCase()} in ${names}.\n\nSample: N=${total}\nLOI: ${audience.loi} minutes\nIR: ${audience.ir}%\n\nThanks,`,
      attachments: i % 4 === 0 ? [{ name: `Brief_${audience.label.replace(/[^A-Za-z0-9]+/g, '_')}.pdf`, size: (60 + i) * KB }] : [],
      studyType: audience.studyType,
      special: i % 9 === 4 ? ['et'] : i % 11 === 6 ? ['fc'] : [],
      specs: [{ label: audience.label, loi: audience.loi, ir: audience.ir, markets }],
      status: BID_STATUS.IN_PROGRESS,
    };
    if (outcome === 'inProgress') return d;
    if (outcome === 'passed') {
      d.status = BID_STATUS.CLOSED;
      d.statusReason = PASS_REASONS[passed % PASS_REASONS.length].label;
      passed += 1;
      d.specs = null;
      d.decline = { after: 4 * HOUR + i * 10 * MIN, template: true };
      return d;
    }
    d.quotedAfter = quotedAfter;
    d.reply = 'Thank you for sharing the project requirements. Please find our estimates below.';
    d.status = BID_STATUS.SUBMITTED;
    if (outcome === 'submitted') {
      // Awaiting feedback: 0, 1 or 2 follow-ups sent so far.
      d.followUps = [quotedAfter + 2 * DAY, quotedAfter + 4 * DAY].slice(0, i % 3).filter((after) => after < ago);
    }
    if (outcome === 'feedback') {
      d.followUp = { after: quotedAfter + DAY, body: `Hi ${d.assignedTo},\n\nThanks for the quote. Our client is reviewing it and will confirm by next week. Could you hold the CPI until then?\n\nRegards,` };
    }
    if (outcome === 'lost') {
      d.status = BID_STATUS.CLOSED;
      d.statusReason = LOST_REASONS[lost % LOST_REASONS.length];
      lost += 1;
      d.followUp = { after: quotedAfter + 2 * DAY, body: `Hi,\n\nThank you for the quote. Unfortunately we will not be going ahead with you on this one.\n\nRegards,` };
    }
    if (outcome === 'ordered') {
      const k = ordered;
      ordered += 1;
      d.status = BID_STATUS.ORDERED;
      const after = quotedAfter + (1 + (i % 4)) * DAY;
      const foreign = k % 5 === 3 ? { currency: 'GBP', fxRate: '0.79' } : k % 5 === 4 ? { currency: 'EUR', fxRate: '0.92' } : {};
      d.order = {
        orderType: audience.studyType,
        cpiFactor: [1, 0.95, 1, 0.9, 1.05, 0.97][k % 6],
        gm: 24 + ((i * 7) % 23),
        pmName: HISTORY_PMS[k % HISTORY_PMS.length],
        after,
        assignAfter: (10 + ((i * 37) % 300)) * MIN,
        ...foreign,
      };
      // Older orders are closed; two of them closed off the approved order value.
      if (ago - after > 20 * DAY) {
        d.order.seedPost = {
          closure: {
            after: 14 * DAY + (i % 5) * DAY,
            factor: [1, 1, 0.94, 1, 1.06][k % 5],
            note: [0.94, 1.06].includes([1, 1, 0.94, 1, 1.06][k % 5]) ? 'Final completes differed from the allocation' : '',
          },
        };
      } else if (k % 4 === 1) {
        d.order.seedPost = { change: { after: 2 * DAY, fields: { special: ['et'] }, note: 'The client added eye tracking for the concept test' } };
      }
    }
    return d;
  });
};

/**
 * Builds bids, orders and the client replies that are still on their way. `quoteFor(bid)` renders the pricing table for seeded replies,
 * `codeFor()` allocates Bid IDs and `nextProjectNumber()` allocates DXD order numbers.
 */
export const buildBiddingSeed = ({ now = Date.now(), quoteFor, codeFor, nextProjectNumber }) => {
  const iso = (ms) => new Date(ms).toISOString();
  const bids = [];
  const orders = [];
  const replies = [];

  const ordered = [...BIDS, ...historyBids()].sort((a, b) => b.ago - a.ago);
  ordered.forEach((d) => {
    const received = now - d.ago;
    const first = inboundMessage({ ...d, at: iso(received) });
    const owner = d.assignedTo || 'Admin User';
    const bid = {
      id: d.key,
      code: codeFor(),
      client: d.client,
      contactName: first.from.name,
      contactEmail: first.from.email,
      subject: d.subject,
      segments: d.segments,
      assignedTo: d.assignedTo,
      status: d.status,
      statusReason: d.statusReason || '',
      receivedAt: iso(received),
      submittedAt: null,
      lastQuotedAt: null,
      firstAssignedAt: d.assignedTo ? iso(received + 5 * MIN) : null,
      studyType: d.studyType || '',
      studyTypeOther: '',
      thread: [first],
      specs: seedSpecs(d),
      specsRev: 0,
      internalNotes: [],
      followUps: [],
      reopenings: [],
      possibleDuplicates: [],
      dismissedDuplicates: [],
      log: [{ id: `${d.key}-l1`, at: iso(received), who: 'Inbox sync', type: 'received', text: `Bid email received at ${BIDS_INBOX}` }],
    };
    if (d.assignedTo) {
      bid.log.push({ id: `${d.key}-l2`, at: iso(received + 5 * MIN), who: 'Admin User', type: 'assign', text: `Assigned to ${d.assignedTo}` });
    }

    if (d.acknowledged) {
      const at = received + d.acknowledged.after;
      const duration = ackDuration(d.acknowledged.amount, d.acknowledged.unit);
      const email = acknowledgementEmail(bid, owner, duration);
      const dueAt = iso(at + duration.minutes * MIN);
      const messageId = `${d.key}-ack`;
      bid.thread.push({
        ...outboundMessage({ to: email.to, cc: email.cc, subject: email.subject, body: email.text, at: iso(at), sentBy: owner }),
        id: messageId,
        html: email.html,
        inReplyTo: first.id,
        ack: { label: duration.label, dueAt },
      });
      const { amount, unit, minutes, label } = duration;
      bid.acknowledgements = [
        { id: `${d.key}-ack1`, at: iso(at), who: owner, amount, unit, minutes, label, dueAt, to: email.to, cc: email.cc, subject: email.subject, body: email.text, html: email.html, messageId },
      ];
      bid.log.push({ id: `${d.key}-l7`, at: iso(at), who: owner, type: 'acknowledged', text: `Acknowledgement sent to ${email.to.join(', ')}: update within the next ${label}` });
    }

    if (d.quotedAfter) {
      const at = received + d.quotedAfter;
      bid.submittedAt = iso(at);
      bid.lastQuotedAt = iso(at);
      bid.thread.push(
        outboundMessage({
          to: [first.from.email],
          cc: first.cc,
          subject: buildQuoteSubject(d.subject, bid),
          at: iso(at),
          sentBy: owner,
          body: `Hi ${first.from.name.split(' ')[0]},\n\n${d.reply}\n\n${quoteFor(bid)}\n\nBest regards,\n${owner}\n${BIDS_INBOX_NAME} | ${BIDS_INBOX}`,
        }),
      );
      bid.log.push({ id: `${d.key}-l3`, at: iso(at), who: owner, type: 'email', text: `Quote sent to ${first.from.email}` });
      bid.log.push({ id: `${d.key}-l4`, at: iso(at), who: owner, type: 'status', text: `Status changed from ${BID_STATUS.IN_PROGRESS} to ${BID_STATUS.SUBMITTED}` });
    }

    // Follow-ups on the quote (Template_DX Follow up 1 / 2), while the client's feedback is awaited.
    (d.followUps || []).forEach((after, i) => {
      const at = iso(received + after);
      const key = i === 0 ? 'followUp1' : 'followUp2';
      const email = followUpEmail(bid, owner, { key });
      const messageId = `${d.key}-fu${i + 1}`;
      bid.thread.push({ ...outboundMessage({ to: email.to, cc: email.cc, subject: email.subject, body: email.text, at, sentBy: owner }), id: messageId, html: email.html, followUp: { n: i + 1, key } });
      bid.followUps.push({ id: `${d.key}-f${i + 1}`, at, who: owner, key, n: i + 1, to: email.to, messageId });
      bid.log.push({ id: `${d.key}-lf${i + 1}`, at, who: owner, type: 'email', text: `Follow-up ${i + 1} sent to ${email.to.join(', ')}: quote awaiting feedback` });
    });
    if (d.followUp) {
      const at = received + d.followUp.after;
      bid.thread.push(inboundMessage({ ...d, subject: buildQuoteSubject(d.subject, bid), body: d.followUp.body, attachments: [], at: iso(at) }));
    }
    if (d.decline) {
      const at = received + d.decline.after;
      if (d.decline.template) {
        const email = closingEmail(bid, owner, { reason: d.statusReason });
        bid.thread.push({ ...outboundMessage({ to: email.to, cc: email.cc, subject: email.subject, body: email.text, at: iso(at), sentBy: owner }), id: `${d.key}-closing`, html: email.html, closing: true });
      } else {
        bid.thread.push({
          ...outboundMessage({ to: [first.from.email], subject: buildQuoteSubject(d.subject, bid), body: `${d.decline.body}\n\nBest regards,\n${owner}\n${BIDS_INBOX_NAME} | ${BIDS_INBOX}`, at: iso(at), sentBy: owner }),
          closing: true,
        });
      }
    }
    if (d.statusReason) {
      const at = received + (d.followUp?.after || d.decline?.after || HOUR) + 10 * MIN;
      bid.log.push({ id: `${d.key}-l5`, at: iso(at), who: owner, type: 'status', text: `Status changed to ${d.status} (${d.statusReason})` });
      if (d.status === BID_STATUS.CLOSED) {
        bid.closedAt = iso(at);
        bid.closedBy = owner;
      }
    }

    if (d.order) {
      const at = received + d.order.after;
      const number = nextProjectNumber(orders);
      const assignedAt = d.order.pmName ? iso(at + (d.order.assignAfter || 0)) : null;
      orders.push({
        id: `ord-${d.key}`,
        projectNumber: String(number),
        projectId: `DXD-${number}`,
        bidId: bid.id,
        bidCode: bid.code,
        client: bid.client,
        orderType: d.order.orderType,
        methodology: d.order.methodology || '',
        currency: d.order.currency || BASE_CURRENCY,
        fxRate: d.order.fxRate || '',
        // How far the final CPI moved from the bid CPI; turned into the order's priced scope by the API.
        cpiFactor: d.order.cpiFactor || 1,
        approval: null,
        documents: [],
        additionalMarkets: [],
        project: null,
        pmName: d.order.pmName,
        notes: '',
        gm: d.order.gm ?? null,
        receivedAt: iso(at),
        assignedAt,
        raisedBy: owner,
        seedPost: seedPost(d.order.seedPost, at, iso),
      });
      bid.log.push({ id: `${d.key}-l6`, at: iso(at), who: owner, type: 'order', text: `Order DXD-${number} raised` });
    }
    (d.notes || []).forEach((n, i) => {
      const order = orders.find((o) => o.bidId === bid.id);
      bid.internalNotes.push({ id: `${d.key}-n${i + 1}`, at: iso(received + n.after), who: n.who, role: n.role || ROLES.SALES, text: n.text, orderId: order?.id || null, projectId: order?.projectId || null });
    });

    if (d.clientReply) {
      const dueAt = iso(now + d.clientReply.after);
      const message = inboundMessage({ ...d, subject: buildQuoteSubject(d.subject, bid), body: d.clientReply.body, attachments: [], at: dueAt });
      replies.push({ id: `${d.key}-reply`, dueAt, message });
    }

    bids.push(bid);
  });

  return { bids, orders, replies };
};
