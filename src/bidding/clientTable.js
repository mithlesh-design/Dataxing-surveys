// Client tables: a client often sends its own table (markets, sample, LOI, IR, target CPI...) in the email or as a
// pasted sheet. Instead of retyping it, the Specs tab reads the table, maps its columns to our specs automatically
// (the mapping can be changed by hand) and fills the standard matrix, so the quote goes out in our format with no
// duplicate data entry.
import { COUNTRIES } from '../data/constants';
import { normalizeSegments } from './constants';
import { sanitizeEmailHtml } from './quoteEmail';
import { newMarket, newTargetGroup } from './specs';

export const COLUMN_ROLES = [
  { value: '', label: 'Ignore' },
  { value: 'group', label: 'Target group / audience' },
  { value: 'segment', label: 'Segment (B2B / B2C)' },
  { value: 'market', label: 'Market / country' },
  { value: 'n', label: 'N (sample size)' },
  { value: 'loi', label: 'LOI (minutes)' },
  { value: 'ir', label: 'IR (%)' },
  { value: 'cpi', label: 'CPI' },
];

// Header words for each role, most specific first.
const ROLE_PATTERNS = [
  ['cpi', /\b(cpi|cost per|price|rate|budget)\b/i],
  ['loi', /\b(loi|length|duration|minutes?|mins?)\b/i],
  ['ir', /\b(ir|incidence|qualif)/i],
  ['segment', /\b(segment|b2b|b2c)\b/i],
  ['market', /\b(country|countries|market|mkt|geo|region|location)\b/i],
  ['n', /^\s*n\s*$|\b(sample|completes?|quota|size|n=|count|respondents?)\b/i],
  ['group', /\b(audience|target|tg|group|profile|respondent type|population|segment name)\b/i],
];

export const guessRole = (header) => {
  const h = String(header || '').trim();
  if (!h) return '';
  const hit = ROLE_PATTERNS.find(([, re]) => re.test(h));
  return hit ? hit[0] : '';
};

const COUNTRY_ALIASES = { usa: 'US', 'united states': 'US', 'united states of america': 'US', us: 'US', uk: 'UK', 'united kingdom': 'UK', 'great britain': 'UK', gb: 'UK', uae: 'AE', 'south korea': 'KR', korea: 'KR' };

/** The country code for a cell ("Germany", "DE", "USA"...), or ''. */
export const countryCode = (value) => {
  const v = String(value || '').trim();
  if (!v) return '';
  const lower = v.toLowerCase();
  if (COUNTRY_ALIASES[lower]) return COUNTRY_ALIASES[lower];
  const byCode = COUNTRIES.find((c) => c.code.toLowerCase() === lower);
  if (byCode) return byCode.code;
  const byName = COUNTRIES.find((c) => c.name.toLowerCase() === lower);
  return byName ? byName.code : '';
};

// "N=1,000" -> 1000, "15 min" -> 15, "30%" -> 30, "$4.50" -> 4.5
export const numberIn = (value) => {
  const m = String(value ?? '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : NaN;
};

const cellsOf = (line, sep) => {
  if (sep === '|') return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
  if (sep === ',') {
    const out = [];
    let cur = '';
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) {
        out.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }
  return line.split(sep).map((c) => c.trim());
};

/** Rows of cells from pasted text: tab-separated (Excel, Sheets), pipe-separated or CSV. */
export const parseTableText = (text) => {
  const lines = String(text || '')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/^\s*\|?\s*:?-{2,}/.test(l));
  if (!lines.length) return [];
  const sep = lines.some((l) => l.includes('\t')) ? '\t' : lines.some((l) => l.includes('|')) ? '|' : ',';
  return lines.map((l) => cellsOf(l, sep)).filter((r) => r.some(Boolean));
};

// Rows of an HTML table, with merged cells repeated on every row and column they cover.
const htmlTableRows = (table) => {
  const grid = [];
  [...table.rows].forEach((tr, r) => {
    grid[r] = grid[r] || [];
    let c = 0;
    [...tr.cells].forEach((cell) => {
      while (grid[r][c] !== undefined) c += 1;
      const text = cell.textContent.replace(/\s+/g, ' ').trim();
      for (let dr = 0; dr < (cell.rowSpan || 1); dr += 1) {
        grid[r + dr] = grid[r + dr] || [];
        for (let dc = 0; dc < (cell.colSpan || 1); dc += 1) grid[r + dr][c + dc] = text;
      }
      c += cell.colSpan || 1;
    });
  });
  return grid.map((r) => r.map((v) => v ?? ''));
};

/**
 * Tables found in the client's emails on a bid's thread (HTML tables, or pipe / tab separated lines in plain
 * text): [{ messageId, from, at, rows }], newest email first. Tables with fewer than 2 rows or columns are skipped.
 */
export const tablesInThread = (thread) =>
  (thread || [])
    .filter((m) => m.direction === 'in')
    .slice()
    .reverse()
    .flatMap((m) => {
      const found = [];
      if (m.html) {
        const tpl = document.createElement('template');
        tpl.innerHTML = sanitizeEmailHtml(m.html);
        tpl.content.querySelectorAll('table').forEach((t) => found.push(htmlTableRows(t)));
      } else {
        const block = String(m.body || '')
          .split(/\n\s*\n/)
          .map((p) => parseTableText(p.split('\n').filter((l) => l.includes('|') || l.includes('\t')).join('\n')))
          .filter((rows) => rows.length >= 2);
        found.push(...block);
      }
      return found.filter((rows) => rows.length >= 2 && rows[0].length >= 2).map((rows) => ({ messageId: m.id, from: m.from.name || m.from.email, at: m.at, rows }));
    });

/** The role of each column of `rows`, guessed from the header row (each role is used once). */
export const guessMapping = (rows) => {
  const used = new Set();
  return (rows[0] || []).map((h) => {
    const role = guessRole(h);
    if (!role || used.has(role)) return '';
    used.add(role);
    return role;
  });
};

const SEGMENT_RE = { B2B: /\bb2b\b|business|decision maker|itdm|hcp|physician|doctor|nurse|professional/i, B2C: /\bb2c\b|consumer|gen ?pop|adults|shoppers|owners|users|parents/i };

const segmentsFrom = (text, fallback) => {
  const direct = normalizeSegments(String(text || '').split(/[,+/&]| and /i).map((s) => s.trim().toUpperCase()));
  if (direct.length) return direct;
  const guessed = Object.keys(SEGMENT_RE).filter((s) => SEGMENT_RE[s].test(String(text || '')));
  return guessed.length ? normalizeSegments(guessed) : fallback;
};

/**
 * Target groups from the table: data rows (after the header) grouped by audience (and LOI / IR when there is no
 * audience column); each row adds its market with its N and, when mapped, its CPI as a manual CPI in the bid's
 * currency (`toUsd` converts it to the stored USD). Returns { columns, skipped } where skipped counts rows without a
 * known market. `customRows` are the matrix's extra rows (every group gets an empty value for each).
 */
export const groupsFromTable = (rows, mapping, { segments = ['B2C'], customRows = [], toUsd = (v) => v } = {}) => {
  const col = (role) => mapping.indexOf(role);
  const get = (r, role) => (col(role) >= 0 ? r[col(role)] ?? '' : '');
  const groups = new Map();
  let skipped = 0;
  rows.slice(1).forEach((r) => {
    const code = countryCode(get(r, 'market'));
    if (!code) {
      skipped += 1;
      return;
    }
    const label = String(get(r, 'group')).trim();
    const loi = numberIn(get(r, 'loi'));
    const ir = numberIn(get(r, 'ir'));
    const key = label || `${Number.isFinite(loi) ? loi : ''}|${Number.isFinite(ir) ? ir : ''}`;
    const segText = col('segment') >= 0 ? get(r, 'segment') : label;
    const g = groups.get(key) || { label, loi, ir, segments: segmentsFrom(segText, segments), markets: [] };
    if (!Number.isFinite(g.loi) && Number.isFinite(loi)) g.loi = loi;
    if (!Number.isFinite(g.ir) && Number.isFinite(ir)) g.ir = ir;
    if (!g.markets.some((m) => m.code === code)) {
      const n = numberIn(get(r, 'n'));
      const cpi = numberIn(get(r, 'cpi'));
      g.markets.push(
        newMarket(code, {
          n: Number.isInteger(n) && n > 0 ? String(n) : '',
          ...(Number.isFinite(cpi) && cpi > 0 ? { cpi: String(Math.round(toUsd(cpi) * 10000) / 10000), cpiManual: true } : {}),
        }),
      );
    }
    groups.set(key, g);
  });
  const columns = [...groups.values()].map((g, i) =>
    newTargetGroup(i + 1, {
      label: g.label || `Client / Aud ${i + 1}`,
      segments: g.segments,
      loi: Number.isFinite(g.loi) ? String(g.loi) : '',
      ir: Number.isFinite(g.ir) ? String(g.ir) : '',
      markets: g.markets,
      custom: Object.fromEntries(customRows.map((cr) => [cr.id, ''])),
    }),
  );
  return { columns, skipped };
};
