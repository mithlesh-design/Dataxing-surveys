import { childNameOf, projectIdOf, totalQuota } from '../../api/surveyApi';
import { countryName } from '../../data/constants';
import { aggregateHits, dropoutPct, HIT } from '../../utils/stats';
import { formatDateTime, fixed2 } from '../../utils/format';
import { dynamicLinks, staticLinks, surveyEnd, surveyStart } from '../../utils/links';

const yesNo = (v) => (v ? 'Yes' : 'No');

// Rows of [left, right] pairs (null = empty cell); a single-item row spans the full width.
export function InfoGrid({ rows }) {
  const cell = (item) =>
    item ? (
      <p className="mb-2 text-break">
        <strong>{item[0]}:</strong> {item[1]}
      </p>
    ) : null;
  return (
    <div className="dx-info-grid">
      {rows.map((row, i) => (
        <div className="row" key={i}>
          {row.length === 1 ? (
            <div className="col-12">{cell(row[0])}</div>
          ) : (
            <>
              <div className="col-md-6">{cell(row[0])}</div>
              <div className="col-md-6">{cell(row[1])}</div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

// Detail rows for a survey (or one of its markets), in the reference's field order.
export const detailRows = (survey, child = null) => {
  const stats = aggregateHits(child ? survey.hits.filter((h) => h[HIT.CODE] === child.code) : survey.hits);
  return [
    [
      ['Survey Id', child ? child.id : survey.id],
      ['Survey Unique Id', survey.surveyUniqueId],
    ],
    ...(child ? [[['Parent Id', survey.id], null]] : []),
    [
      ['Project Name', child ? childNameOf(survey, child) : survey.projectName],
      ['Project Id', projectIdOf(survey)],
    ],
    [
      ['Start-End IP Validated', yesNo(survey.validateStartEndIp)],
      ['Country Validated', yesNo(survey.validateCountry)],
    ],
    [
      ['Description', `Survey On ${survey.description}`],
      ['Client', survey.client],
    ],
    [
      ['Start Date', formatDateTime(surveyStart(survey))],
      ['End Date', formatDateTime(surveyEnd(survey))],
    ],
    [
      ['PM Name', survey.pmName],
      ['Client Quota', child ? child.clientQuota : totalQuota(survey)],
    ],
    [
      ['Survey Length', survey.surveyLength],
      ['Speeder Limit (In minutes)', survey.speederLimit],
    ],
    [
      ['Cost Per Interview', `${survey.currency}${survey.costPerInterview}`],
      ['Client IR', survey.clientIr],
    ],
    [
      ['Dropouts%', fixed2(dropoutPct(stats))],
      ['Hits', stats.hits],
    ],
    [
      ['Country', child ? countryName(child.code) : survey.children.map((c) => c.code).join(', ') || 'N.A.'],
      ['IP Unique', yesNo(survey.ipUnique)],
    ],
    [
      ['Survey URL Identifier', survey.surveyUrlIdentifier],
      ['Devices', Object.entries(survey.devices || {}).filter(([, v]) => v).map(([k]) => k).join(', ') || '—'],
    ],
  ];
};

export function LinksBlock({ title, note, links }) {
  return (
    <div className="mb-3">
      <h6 className="dx-section-title">{title}</h6>
      <div className="alert alert-info dx-note">{note}</div>
      {links.map(([label, url]) => (
        <p key={label} className="mb-2 text-break">
          <strong>{label}:</strong> <span className="dx-link-text">{url}</span>
        </p>
      ))}
    </div>
  );
}

const DYNAMIC_NOTE = (
  <>
    <strong>Note for Survey Provider:</strong> Replace <code>{'{userid}'}</code> in the URLs below with the provider&apos;s respondent
    ID variable (e.g. <code>[%RID%]</code>, <code>{'{{respondent_id}}'}</code>, <code>##RID##</code>, etc.). The <code>{'{userid}'}</code>{' '}
    token is a placeholder &mdash; if it arrives at our server unchanged, the hit cannot be registered.
  </>
);

const STATIC_NOTE = (
  <>
    <strong>Note for Survey Provider:</strong> Replace <code>{'{userid}'}</code> in the URLs below with the provider&apos;s respondent
    ID variable (e.g. <code>[%RID%]</code>, <code>{'{{respondent_id}}'}</code>, <code>##RID##</code>, etc.). The outcome is recorded
    from that ID. If <code>{'{userid}'}</code> is left unreplaced, the respondent still sees the thank-you page, but the hit is not
    registered.
  </>
);

export function RedirectLinks({ survey }) {
  return (
    <>
      <LinksBlock title="Dynamic Links" note={DYNAMIC_NOTE} links={dynamicLinks(survey)} />
      <LinksBlock title="Static Links" note={STATIC_NOTE} links={staticLinks()} />
    </>
  );
}
