// Historical references built from earlier bids: the CPIs quoted for similar markets and audiences, and IR
// benchmarks by market, audience and methodology (study type). The API gives one "quote line" per market of each
// target group of every bid that was quoted (see biddingApi.quoteHistory):
//   { bidId, code, client, owner, status, at, studyType, segments, group, country, loi, ir, n, cpiUsd, finalCpiUsd }
// finalCpiUsd is the CPI the order was raised at (null when the bid was not ordered). Amounts are in USD.

const finite = (v) => Number.isFinite(v);

/** count / average / median / min / max of `values` (non-numbers are ignored); null when there is none. */
export const stats = (values) => {
  const v = values.filter(finite).sort((a, b) => a - b);
  if (!v.length) return null;
  const sum = v.reduce((s, x) => s + x, 0);
  const mid = Math.floor(v.length / 2);
  return { count: v.length, avg: sum / v.length, median: v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2, min: v[0], max: v[v.length - 1] };
};

// How far a quote line is from what is being priced (0 = same LOI, IR and study type).
const distance = (line, { loi, ir, studyType }) => {
  let d = 0;
  if (finite(loi) && finite(line.loi)) d += Math.abs(line.loi - loi) / Math.max(loi, 5);
  if (finite(ir) && finite(line.ir)) d += Math.abs(line.ir - ir) / Math.max(ir, 5);
  if (studyType && line.studyType && line.studyType !== studyType) d += 0.25;
  return d;
};

/**
 * Earlier quotes for the same market and an overlapping audience (segment), closest in LOI / IR / study type first:
 * [{ ...line, distance }]. `excludeBidId` leaves the bid being priced out.
 */
export const similarQuotes = (lines, { country, segments = [], loi, ir, studyType }, { excludeBidId = null, limit = 5 } = {}) =>
  lines
    .filter((l) => l.bidId !== excludeBidId && l.country === country && finite(l.cpiUsd))
    .filter((l) => !segments.length || l.segments.some((s) => segments.includes(s)))
    .map((l) => ({ ...l, distance: distance(l, { loi, ir, studyType }) }))
    .sort((a, b) => a.distance - b.distance || (a.at < b.at ? 1 : -1))
    .slice(0, limit);

/** The CPI reference for a market of a target group: the close quotes and their CPI summary (null without any). */
export const cpiReference = (lines, query, options) => {
  const close = similarQuotes(lines, query, { ...options, limit: 50 }).filter((l) => l.distance <= 1);
  if (!close.length) return null;
  return {
    quotes: close.slice(0, options?.limit ?? 5),
    quoted: stats(close.map((l) => l.cpiUsd)),
    ordered: stats(close.map((l) => l.finalCpiUsd)),
  };
};

/**
 * IR benchmarks: one row per market × audience (segment) × methodology (study type) with the IRs quoted (`quoted`)
 * and those of the bids that were ordered (`ordered`), most bids first. `filter` = { country, segment, studyType }.
 */
export const irBenchmarks = (lines, filter = {}) => {
  const groups = new Map();
  lines.forEach((l) => {
    if (!finite(l.ir)) return;
    l.segments.forEach((segment) => {
      if (filter.country && l.country !== filter.country) return;
      if (filter.segment && segment !== filter.segment) return;
      if (filter.studyType && l.studyType !== filter.studyType) return;
      const key = `${l.country}|${segment}|${l.studyType || ''}`;
      const g = groups.get(key) || { key, country: l.country, segment, studyType: l.studyType || '', lines: [] };
      g.lines.push(l);
      groups.set(key, g);
    });
  });
  return [...groups.values()]
    .map((g) => ({
      key: g.key,
      country: g.country,
      segment: g.segment,
      studyType: g.studyType,
      bids: new Set(g.lines.map((l) => l.bidId)).size,
      quoted: stats(g.lines.map((l) => l.ir)),
      ordered: stats(g.lines.filter((l) => finite(l.finalCpiUsd)).map((l) => l.ir)),
      loi: stats(g.lines.map((l) => l.loi)),
      lastAt: g.lines.map((l) => l.at).sort().pop(),
    }))
    .sort((a, b) => b.bids - a.bids || a.country.localeCompare(b.country));
};

/** The IR benchmark for one market and audience: the study type's own when it has one, else every study type. */
export const irBenchmarkFor = (lines, { country, segments = [], studyType }, excludeBidId = null) => {
  const pool = lines.filter((l) => l.bidId !== excludeBidId && l.country === country && finite(l.ir) && (!segments.length || l.segments.some((s) => segments.includes(s))));
  const same = studyType ? pool.filter((l) => l.studyType === studyType) : [];
  const used = same.length ? same : pool;
  const s = stats(used.map((l) => l.ir));
  return s ? { ...s, bids: new Set(used.map((l) => l.bidId)).size, byStudyType: Boolean(same.length) } : null;
};
