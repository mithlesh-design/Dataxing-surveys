// Reference data shared by the Schedule Survey and Surveys modules.

export const PROJECT_ID_PREFIX = 'DXD-';

export const SURVEY_STATUSES = ['Test', 'Live', 'On Hold', 'Ids Awaited', 'End'];

export const DESCRIPTIONS = [
  'Education',
  'Fashion and Accessories',
  'Financial Services',
  'Food',
  'Healthcare',
  'Gadgets',
  'Home Care',
  'Lifestyles and Hobbies',
  'Media and Entertainment',
  'Corporate Related',
  'Personal Care and Beauty',
  'Pet Care',
  'Shopping and Retail',
  'Technology and Computing',
  'Toys and Games',
  'Travel',
  'Exciting New',
  'Augment Survey',
];

export const PM_NAMES = [
  'Aarav Mehta',
  'Priya Nair',
  'Rohit Verma',
  'Neha Kapoor',
  'Karan Malhotra',
  'Ananya Iyer',
  'Vikram Rao',
  'Sneha Joshi',
  'Arjun Desai',
  'Meera Pillai',
  'Siddharth Bose',
  'Ishita Chawla',
];

export const CLIENTS = [
  'Apex Insights',
  'BlueOrbit Research',
  'Cobalt Analytics',
  'Crestline Panels',
  'Delta Opinion Group',
  'DX [In-House]',
  'Everpeak Data',
  'Fieldstone MR',
  'Granite Market Labs',
  'Horizon Consumer Studies',
  'Ivory Research Co.',
  'Juniper Insight Partners',
  'Keystone Surveys',
  'Lumen Field Services',
  'Meridian Sampling',
  'Northwind Research',
  'Orchard Analytics',
  'Pinnacle Panel Group',
  'Quartz Data Works',
  'Redwood Intelligence',
];

// Sample partners (vendors). Default redirect URLs pre-fill the "Add Partner" form.
export const PARTNER_DIRECTORY = [
  'Altura Sample',
  'Brightpath Panels',
  'Cascade Respondents',
  'Driftwood Survey Hub',
  'Echo Opinion Network',
  'Fernleaf Research',
  'Glacier Sample Co.',
  'Harbor Voices',
  'Indigo Panel Partners',
  'Jetstream Insights',
  'Kestrel Sampling',
  'Larkspur Audience',
  'Monarch Respondent Network',
  'Nimbus Survey Supply',
  'Opal Sample Exchange',
].map((name, i) => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return {
    id: `prt-${String(i + 1).padStart(3, '0')}`,
    name,
    completedUrl: `https://${slug}.example.com/return?status=complete&ruid={userid}`,
    quotaFullUrl: `https://${slug}.example.com/return?status=overquota&ruid={userid}`,
    terminateUrl: `https://${slug}.example.com/return?status=terminate&ruid={userid}`,
    qualityTerminateUrl: `https://${slug}.example.com/return?status=quality&ruid={userid}`,
  };
});

export const PRESCREEN_QUESTIONS = [
  { id: 'pq-01', text: 'What is your age group?', type: 'Custom' },
  { id: 'pq-02', text: 'Are you the primary grocery shopper in your household?', type: 'Custom' },
  { id: 'pq-03', text: 'Which of the following best describes your employment status?', type: 'Custom' },
  { id: 'pq-04', text: 'In which sector do you work?', type: 'Custom' },
  { id: 'pq-05', text: 'Do you own or lease a car?', type: 'Custom' },
  { id: 'pq-06', text: 'What age are the children in your household?', type: 'Custom' },
  { id: 'pq-07', text: 'Which of these devices do you personally own?', type: 'Custom' },
  { id: 'pq-08', text: 'How often do you travel internationally?', type: 'Custom' },
  { id: 'pq-09', text: 'Which best describes your organization’s size?', type: 'Custom' },
  { id: 'pq-10', text: 'Are you involved in IT purchase decisions at work?', type: 'Custom' },
];

export const DEFAULT_DISCLAIMER =
  'Disclaimer: Dear Respondent, Thank you for your continued patronage. Please note that your points will be awarded within 60 days of project closure. To serve you more, we request that you always keep your profile up to date. Your valuable profile is a guiding light for the Online Market Research Industry, please visit <a href="/" target="_blank" style="color: orange;">dataxing.com</a> to login and update your profile for a more rewarding journey ahead ! Thank you.';

// Countries where DataXing operates its own panel. These get the full "panel" tab.
export const PANEL_COUNTRY_CODES = ['IN', 'JP', 'MY', 'PH', 'SG', 'UK'];

const COUNTRY_SOURCE =
  'AF:Afghanistan|AL:Albania|DZ:Algeria|AD:Andorra|AO:Angola|AG:Antigua and Barbuda|AR:Argentina|AM:Armenia|AU:Australia|AT:Austria|AZ:Azerbaijan|BS:The Bahamas|BH:Bahrain|BD:Bangladesh|BB:Barbados|BY:Belarus|BE:Belgium|BZ:Belize|BJ:Benin|BT:Bhutan|BO:Bolivia|BA:Bosnia and Herzegovina|BW:Botswana|BR:Brazil|BN:Brunei|BG:Bulgaria|BF:Burkina Faso|BI:Burundi|CV:Cabo Verde|KH:Cambodia|CM:Cameroon|CA:Canada|CF:Central African Republic|TD:Chad|CL:Chile|CN:China|CO:Colombia|KM:Comoros|CG:Congo|CD:Congo (DRC)|CR:Costa Rica|CI:Côte d’Ivoire|HR:Croatia|CU:Cuba|CY:Cyprus|CZ:Czechia|DK:Denmark|DJ:Djibouti|DM:Dominica|DO:Dominican Republic|EC:Ecuador|EG:Egypt|SV:El Salvador|GQ:Equatorial Guinea|ER:Eritrea|EE:Estonia|SZ:Eswatini|ET:Ethiopia|FJ:Fiji|FI:Finland|FR:France|GA:Gabon|GM:Gambia|GE:Georgia|DE:Germany|GH:Ghana|GR:Greece|GD:Grenada|GT:Guatemala|GN:Guinea|GW:Guinea-Bissau|GY:Guyana|HT:Haiti|HN:Honduras|HK:Hong Kong|HU:Hungary|IS:Iceland|IN:India|ID:Indonesia|IR:Iran|IQ:Iraq|IE:Ireland|IL:Israel|IT:Italy|JM:Jamaica|JP:Japan|JO:Jordan|KZ:Kazakhstan|KE:Kenya|KI:Kiribati|KW:Kuwait|KG:Kyrgyzstan|LA:Laos|LV:Latvia|LB:Lebanon|LS:Lesotho|LR:Liberia|LY:Libya|LI:Liechtenstein|LT:Lithuania|LU:Luxembourg|MG:Madagascar|MW:Malawi|MY:Malaysia|MV:Maldives|ML:Mali|MT:Malta|MH:Marshall Islands|MR:Mauritania|MU:Mauritius|MX:Mexico|FM:Micronesia|MD:Moldova|MC:Monaco|MN:Mongolia|ME:Montenegro|MA:Morocco|MZ:Mozambique|MM:Myanmar|NA:Namibia|NR:Nauru|NP:Nepal|NL:Netherlands|NZ:New Zealand|NI:Nicaragua|NE:Niger|NG:Nigeria|KP:North Korea|MK:North Macedonia|NO:Norway|OM:Oman|PK:Pakistan|PW:Palau|PS:Palestine|PA:Panama|PG:Papua New Guinea|PY:Paraguay|PE:Peru|PH:Philippines|PL:Poland|PT:Portugal|QA:Qatar|RO:Romania|RU:Russia|RW:Rwanda|KN:Saint Kitts and Nevis|LC:Saint Lucia|VC:Saint Vincent and the Grenadines|WS:Samoa|SM:San Marino|ST:Sao Tome and Principe|SA:Saudi Arabia|SN:Senegal|RS:Serbia|SC:Seychelles|SL:Sierra Leone|SG:Singapore|SK:Slovakia|SI:Slovenia|SB:Solomon Islands|SO:Somalia|ZA:South Africa|KR:South Korea|SS:South Sudan|ES:Spain|LK:Sri Lanka|SD:Sudan|SR:Suriname|SE:Sweden|CH:Switzerland|SY:Syria|TW:Taiwan|TJ:Tajikistan|TZ:Tanzania|TH:Thailand|TL:Timor-Leste|TG:Togo|TO:Tonga|TT:Trinidad and Tobago|TN:Tunisia|TR:Turkey|TM:Turkmenistan|TV:Tuvalu|UG:Uganda|UA:Ukraine|AE:United Arab Emirates|UK:United Kingdom|US:USA|UY:Uruguay|UZ:Uzbekistan|VU:Vanuatu|VA:Vatican City|VE:Venezuela|VN:Vietnam|YE:Yemen|ZM:Zambia|ZW:Zimbabwe';

export const COUNTRIES = COUNTRY_SOURCE.split('|').map((pair) => {
  const [code, name] = pair.split(':');
  return { code, name };
});

const COUNTRY_BY_CODE = Object.fromEntries(COUNTRIES.map((c) => [c.code, c]));

export const countryName = (code) => COUNTRY_BY_CODE[code]?.name || code;
export const isPanelCountry = (code) => PANEL_COUNTRY_CODES.includes(code);

// Header "All Countries" switcher lists the panel markets.
export const HEADER_COUNTRIES = PANEL_COUNTRY_CODES.map((code) => ({
  code,
  label: `${countryName(code)} (${code})`,
}));

// Filter dropdowns show India and USA first, as in the reference.
export const FILTER_COUNTRIES = [
  COUNTRY_BY_CODE.IN,
  COUNTRY_BY_CODE.US,
  ...COUNTRIES.filter((c) => c.code !== 'IN' && c.code !== 'US'),
];

// Hit outcome codes stored in a survey's hit log.
export const OUTCOMES = {
  C: 'Completed',
  T: 'Terminated',
  O: 'Over Quota',
  Q: 'Quality Terminated',
  P: 'PQ Terminated',
  V: 'Verisoul Blocked',
  D: 'Dropout',
};

export const CURRENT_USER = { name: 'Admin User', email: 'admin@dataxing.local' };
