// Demo data for the Bidding module: bid emails received at the sales inbox, plus a few emails still
// waiting in the inbox that "Sync Emails" pulls in. Times are relative to the moment the demo data is created.
// Client, contact and PM names are fictional placeholders.
import { ALL_DEVICES, BASE_CURRENCY, BID_STATUS, BIDS_INBOX, BIDS_INBOX_NAME } from '../constants';
import { DEFAULT_RATE_CARD } from '../rateCards';
import { DEFAULT_INCLUDE, newCustomRow, newMarket, newTargetGroup, segmentGroups } from '../specs';
import { buildQuoteSubject } from '../quoteEmail';
import { ackDuration, acknowledgementEmail } from '../acknowledgement';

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
 */
const BIDS = [
  {
    key: 'bid-001',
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
    statusReason: 'Niche Target',
    specs: null,
    decline: {
      after: 6 * HOUR,
      body: `Hi Tom,

Thank you for thinking of us. Unfortunately this target is too niche for our UK panel at N=150, so we will not be able to bid on this one.

Happy to help with any future projects.`,
    },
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
    order: { orderType: 'SURVEY_PROGRAMMING', cpiFactor: 0.95, pmName: 'Priya Nair', after: 4 * HOUR, assignAfter: 2 * HOUR },
  },
  {
    key: 'bid-009',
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
    order: { orderType: 'SAMPLE_ONLY', pmName: '', after: 17 * HOUR },
  },
  {
    key: 'bid-010',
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
    order: { orderType: 'FULL_SERVICE', currency: 'INR', fxRate: '85', pmName: 'Priya Nair', after: 14 * HOUR, assignAfter: 25 * MIN },
  },
];

// Emails still waiting in the inbox; "Sync Emails" turns them into bids.
const INBOX = [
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

export const inboundMessage = ({ client, person, subject, body, attachments = [], cc = [], at }) => {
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
  return { rateCardId: DEFAULT_RATE_CARD, include: { ...DEFAULT_INCLUDE }, rows, columns, devices: d.devices || [...ALL_DEVICES], ...currency };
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

  const ordered = BIDS.slice().sort((a, b) => b.ago - a.ago);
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
      thread: [first],
      specs: seedSpecs(d),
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

    if (d.followUp) {
      const at = received + d.followUp.after;
      bid.thread.push(inboundMessage({ ...d, subject: buildQuoteSubject(d.subject, bid), body: d.followUp.body, attachments: [], at: iso(at) }));
    }
    if (d.decline) {
      const at = received + d.decline.after;
      bid.thread.push({
        ...outboundMessage({ to: [first.from.email], subject: buildQuoteSubject(d.subject, bid), body: `${d.decline.body}\n\nBest regards,\n${owner}\n${BIDS_INBOX_NAME} | ${BIDS_INBOX}`, at: iso(at), sentBy: owner }),
        closing: true,
      });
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
        receivedAt: iso(at),
        assignedAt,
        raisedBy: owner,
      });
      bid.log.push({ id: `${d.key}-l6`, at: iso(at), who: owner, type: 'order', text: `Order DXD-${number} raised` });
    }

    if (d.clientReply) {
      const dueAt = iso(now + d.clientReply.after);
      const message = inboundMessage({ ...d, subject: buildQuoteSubject(d.subject, bid), body: d.clientReply.body, attachments: [], at: dueAt });
      replies.push({ id: `${d.key}-reply`, dueAt, message });
    }

    bids.push(bid);
  });

  return { bids, orders, replies };
};
