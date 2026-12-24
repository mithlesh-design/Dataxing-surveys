// Standard email templates (Template_DX): the client emails (acknowledgement, lost / pass, the bid quote, two
// follow-ups) and the internal new-order mail. Users can customise the wording on Bidding > Templates (and per email
// before sending), but not the format: the greeting, the quote table, the signature and the email trail are always
// added by the system, and the placeholders a template needs ({responseTime}, {reason}...) must stay in it.
//
// A template is a set of sections, each a list of lines (paragraphs, or bullets for a `list` section). The saved
// customisations live with the rest of the Bidding data; registerTemplateSource gives this module access to them.
import { LOST_GROUP, LOST_REASONS, PASS_GROUP, PASS_REASONS } from './constants';

export const PLACEHOLDERS = {
  responseTime: { label: 'Committed response time', sample: 'within the next 2 hours' },
  reason: { label: 'Reason for declining', sample: 'the required methodology' },
  targetingApproach: { label: 'Targeting approach', sample: 'US adults 18+ who are primary grocery shoppers' },
  deviceLine: { label: 'Device line', sample: 'Survey to be device agnostic.' },
  fieldworkSentence: { label: 'Fieldwork days sentence', sample: ' Also, we would need around 5–7 days in the field.' },
  specialLine: { label: 'Special requirements line', sample: 'Special requirements: Facial Coding (FC).' },
  client: { label: 'Client company', sample: 'Pinnacle Panel Group' },
  bidCode: { label: 'Bid ID', sample: 'DXQ-48213' },
};

/**
 * greeting: 'client' ("Hi <first name>,") or 'team' ("Hi Team,"), added by the system.
 * sections: [{ key, label, list?, lines }]; required: placeholders that must stay; placeholders: the ones offered.
 */
export const STANDARD_TEMPLATES = [
  {
    key: 'acknowledgement',
    name: 'Acknowledgement of Bid',
    usedFor: 'Acknowledge on a new bid: tells the client when to expect the proposal.',
    greeting: 'client',
    required: ['responseTime'],
    placeholders: ['responseTime', 'client', 'bidCode'],
    sections: [
      {
        key: 'body',
        label: 'Message',
        lines: [
          'Hope you’re doing well!',
          'Thank you for sharing the requirements and considering us for this opportunity.',
          'We will review the details to assess feasibility and timelines and get back to you {responseTime} with our proposal.',
          'We appreciate the opportunity and look forward to working with you.',
        ],
      },
    ],
  },
  {
    key: 'acknowledgementUpdate',
    name: 'Acknowledgement: new response time',
    usedFor: 'Send a New Response Time, when the bid was already acknowledged.',
    greeting: 'client',
    required: ['responseTime'],
    placeholders: ['responseTime', 'client', 'bidCode'],
    sections: [
      {
        key: 'body',
        label: 'Message',
        lines: [
          'Hope you’re doing well!',
          'Thank you for your patience. We are still reviewing the details to assess feasibility and timelines.',
          'We will get back to you {responseTime} with our proposal.',
          'We appreciate the opportunity and look forward to working with you.',
        ],
      },
    ],
  },
  {
    key: 'closing',
    name: 'Lost / Pass',
    usedFor: 'Marking a bid Bid Lost / Rejected / Passed with "Email the client".',
    greeting: 'client',
    required: ['reason'],
    placeholders: ['reason', 'client', 'bidCode'],
    sections: [
      {
        key: 'body',
        label: 'Message',
        lines: [
          'Thank you for sharing the project requirements and considering us for this opportunity.',
          'However, after carefully reviewing the specifications, unfortunately, we will be unable to offer meaningful support for this project due to {reason}. We would, therefore, respectfully decline this opportunity.',
          'We appreciate your consideration and look forward to collaborating on future projects where we can add greater value.',
          'Please feel free to reach out with any upcoming requirements. We would be happy to assist.',
        ],
      },
    ],
  },
  {
    key: 'quote',
    name: 'Bid Template (quote)',
    usedFor: 'Insert Quote from Specs and Copy to Email: the text around the estimates table.',
    greeting: 'client',
    required: ['targetingApproach', 'deviceLine'],
    placeholders: ['targetingApproach', 'deviceLine', 'fieldworkSentence', 'specialLine', 'client', 'bidCode'],
    sections: [
      {
        key: 'intro',
        label: 'Before the estimates table',
        lines: [
          'Hope you are doing well.',
          'Thank you for sharing the project requirements.',
          'As per the specifications provided below, our targeting approach would be {targetingApproach}.',
          'Kindly refer below the estimates as per your kind consideration:',
        ],
      },
      {
        key: 'notes',
        label: 'Notes (bullets after the table)',
        list: true,
        lines: [
          'No other hard quotas are assumed.',
          '{deviceLine}',
          'In case there is any change in IR or LOI, we would need to revise the cost accordingly.',
          'Survey would be administrated in English/Native languages.{fieldworkSentence}',
          '{specialLine}',
        ],
      },
      {
        key: 'closing',
        label: 'After the notes',
        lines: ['Please feel free to get back to us in case of any concern here, will be happy to assist you.', 'Looking forward working together on this project.'],
      },
    ],
  },
  {
    key: 'followUp1',
    name: 'Follow-up 1',
    usedFor: 'Follow-up Tracker: the first follow-up on a quote awaiting feedback.',
    greeting: 'team',
    required: [],
    placeholders: ['client', 'bidCode'],
    sections: [
      {
        key: 'body',
        label: 'Message',
        lines: [
          'Hope you are doing well!',
          'Just wanted to follow up and check if you had a chance to review the quotation shared earlier.',
          'Please let us know if everything looks good to proceed or if you require any further adjustments, clarifications, or additional details from our end. We would be happy to assist.',
          'Looking forward to the opportunity to work together on this.',
        ],
      },
    ],
  },
  {
    key: 'followUp2',
    name: 'Follow-up 2',
    usedFor: 'Follow-up Tracker: the second and later follow-ups.',
    greeting: 'team',
    required: [],
    placeholders: ['client', 'bidCode'],
    sections: [
      {
        key: 'body',
        label: 'Message',
        lines: [
          'Hope you are doing well!',
          'Just checking if you have had a chance to go through the quotation shared.',
          'Please let us know your thoughts or if anything needs to be revisited from our end. Happy to help with any further details or adjustments.',
          'Looking forward to hearing from you!',
        ],
      },
    ],
  },
];

export const FOLLOW_UP_TEMPLATES = ['followUp1', 'followUp2'];
// The first follow-up uses Follow-up 1, every later one Follow-up 2.
export const followUpTemplateFor = (sentBefore) => (sentBefore > 0 ? 'followUp2' : 'followUp1');

// Words that complete "...due to <phrase>" for the Lost reasons (the Lost / Pass email is off by default for them).
const LOST_PHRASES = {
  'Lower CPI': 'commercial constraints',
  'Timeline not met': 'the required timeline',
  'Client cancelled': 'the change in the project plans',
  'No response from client': 'the time that has passed since the request',
};

let source = () => null;
// Called by the Bidding API with a function that returns the saved settings ({ templates, passReasons }).
export const registerTemplateSource = (fn) => {
  source = fn;
};
const settings = () => source() || {};

export const standardTemplate = (key) => STANDARD_TEMPLATES.find((t) => t.key === key) || null;

/** The template as it is used now: the standard one with the saved wording of each section. */
export const templateFor = (key) => {
  const std = standardTemplate(key);
  if (!std) return null;
  const saved = settings().templates?.[key];
  const sections = std.sections.map((s) => ({ ...s, lines: Array.isArray(saved?.sections?.[s.key]) ? saved.sections[s.key] : s.lines }));
  return { ...std, sections, customised: Boolean(saved), updatedAt: saved?.updatedAt || null, updatedBy: saved?.updatedBy || '' };
};

// { [sectionKey]: lines } of a template, for the email builders and the per-email editors.
export const templateSections = (key) => Object.fromEntries((templateFor(key)?.sections || []).map((s) => [s.key, s.lines]));

const TOKEN_RE = /\{(\w+)\}/g;

// `text` with every {placeholder} that has a value replaced.
export const fill = (text, values = {}) => String(text ?? '').replace(TOKEN_RE, (m, key) => (key in values ? String(values[key] ?? '') : m));

// The lines filled in, without those that end up empty (an optional placeholder with no value).
export const filledLines = (lines, values) => (lines || []).map((l) => fill(l, values).trim()).filter(Boolean);

export const tokensIn = (lines) => [...new Set((lines || []).join('\n').match(TOKEN_RE) || [])].map((t) => t.slice(1, -1));

/**
 * What is wrong with customised `sections` ({ [key]: lines }) for template `key`: { [sectionKey]: message } plus
 * `required` when a required placeholder was removed and `unknown` for placeholders the template cannot fill.
 */
export const templateErrors = (key, sections) => {
  const std = standardTemplate(key);
  const errors = {};
  if (!std) return { template: 'Unknown template.' };
  std.sections.forEach((s) => {
    if (!(sections?.[s.key] || []).some((l) => String(l).trim())) errors[s.key] = `${s.label} cannot be empty.`;
  });
  const all = Object.values(sections || {}).flat();
  const used = tokensIn(all);
  const missing = std.required.filter((p) => !used.includes(p));
  if (missing.length) errors.required = `Keep ${missing.map((p) => `{${p}}`).join(' and ')}: the system fills ${missing.length === 1 ? 'it' : 'them'} in.`;
  const unknown = used.filter((p) => !std.placeholders.includes(p));
  if (unknown.length) errors.unknown = `${unknown.map((p) => `{${p}}`).join(', ')} cannot be filled in this template.`;
  return errors;
};

// Text area value <-> lines: paragraphs (or bullets) separated by a blank line / one per line.
export const linesToText = (lines, list = false) => (lines || []).join(list ? '\n' : '\n\n');
export const textToLines = (text, list = false) =>
  String(text ?? '')
    .split(list ? /\n/ : /\n\s*\n/)
    .map((l) => l.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);

// ---------- pass reasons ----------

/** The reasons offered for Passed / Rejected, with their email phrases (editable on the Templates page). */
export const passReasons = () => {
  const saved = settings().passReasons;
  return Array.isArray(saved) && saved.length ? saved : PASS_REASONS;
};

/** The words that complete "...due to <phrase>" in the Lost / Pass email for `reason`. */
export const reasonPhrase = (reason) => {
  const r = String(reason || '').trim();
  if (!r) return '';
  const pass = passReasons().find((p) => p.label.toLowerCase() === r.toLowerCase());
  if (pass) return pass.phrase;
  if (LOST_PHRASES[r]) return LOST_PHRASES[r];
  return r.charAt(0).toLowerCase() + r.slice(1);
};

// A Lost reason: the client went elsewhere. The Lost / Pass email is not sent by default then.
export const isLostReason = (reason) => LOST_REASONS.includes(reason);

export const passReasonErrors = (list) => {
  if (!Array.isArray(list) || !list.length) return 'Keep at least one reason.';
  const labels = list.map((r) => String(r.label || '').trim().toLowerCase());
  if (labels.some((l) => !l)) return 'Name every reason.';
  if (list.some((r) => !String(r.phrase || '').trim())) return 'Give every reason the words used in the email.';
  if (new Set(labels).size !== labels.length) return 'Each reason can only be listed once.';
  if (list.length > 12) return 'Up to 12 reasons.';
  return '';
};

/** Reason groups for the Bid Lost / Rejected / Passed picker: the Lost reasons and the (editable) pass reasons. */
export const closedReasonGroups = () => [
  { label: LOST_GROUP, reasons: LOST_REASONS },
  { label: PASS_GROUP, reasons: passReasons().map((r) => r.label) },
];
