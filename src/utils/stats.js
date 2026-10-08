import { percent } from './format';

// A hit is stored compactly as [timestampMs, countryCode, mode('T'|'L'), outcome, partnerId|null, loiSeconds].
export const HIT = { TS: 0, CODE: 1, MODE: 2, OUTCOME: 3, PARTNER: 4, LOI: 5 };

export const emptyStats = () => ({
  completes: 0,
  terminates: 0,
  overQuota: 0,
  qualityTerm: 0,
  pqTerminated: 0,
  verisoulBlocked: 0,
  dropouts: 0,
  hits: 0,
  medianLoi: 0,
});

const OUTCOME_FIELD = {
  C: 'completes',
  T: 'terminates',
  O: 'overQuota',
  Q: 'qualityTerm',
  P: 'pqTerminated',
  V: 'verisoulBlocked',
  D: 'dropouts',
};

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export const aggregateHits = (hits, predicate = () => true) => {
  const s = emptyStats();
  const lois = [];
  for (const h of hits) {
    if (!predicate(h)) continue;
    s.hits += 1;
    const field = OUTCOME_FIELD[h[HIT.OUTCOME]];
    if (field) s[field] += 1;
    if (h[HIT.OUTCOME] === 'C' && h[HIT.LOI]) lois.push(h[HIT.LOI] / 60);
  }
  s.medianLoi = median(lois);
  return s;
};

export const dropoutPct = (s) => percent(s.dropouts, s.hits);
export const irPct = (s) => percent(s.completes, s.completes + s.terminates);
