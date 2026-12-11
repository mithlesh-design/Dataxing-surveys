// Rate cards used to suggest a CPI (USD) in the Specs matrix.
// Each card holds one CPI grid per segment: rows are LOI bands, columns are IR bands.
// To plug in a client-specific chart, replace a card's `rates` or add a card. suggestCpi() only reads this data.
// Users cannot choose a card: every bid is assigned DEFAULT_RATE_CARD when it is created (stored as
// specs.rateCardId) and the Specs tab only shows it read-only. Assignment rules (per client, etc.) can go in the API.

// Upper bound of each LOI band, in minutes.
export const LOI_BANDS = [5, 10, 15, 20, 30, 45];
// Lower bound of each IR band, in %.
export const IR_BANDS = [75, 50, 30, 15, 5, 1];

export const LOI_BAND_LABELS = LOI_BANDS.map((max, i) => `${i === 0 ? 1 : LOI_BANDS[i - 1] + 1}–${max} min`);
export const IR_BAND_LABELS = IR_BANDS.map((min, i) => `${min}–${i === 0 ? 100 : IR_BANDS[i - 1] - 1}%`);

// Standard CPIs per segment. Columns follow IR_BANDS (75%+ ... 1–4%), rows follow LOI_BANDS.
const STANDARD = {
  B2C: [
    [1.5, 2, 2.75, 4, 6.5, 11],
    [2.25, 3, 4, 5.75, 9, 15],
    [3, 3.75, 5, 7, 11, 18],
    [3.75, 4.75, 6.25, 8.5, 13, 21],
    [5, 6.25, 8, 11, 16.5, 26],
    [7, 8.75, 11, 15, 22, 34],
  ],
  B2B: [
    [6, 8, 11, 16, 24, 38],
    [9, 12, 16, 22, 32, 50],
    [12, 15, 20, 28, 40, 62],
    [15, 19, 25, 34, 48, 75],
    [20, 25, 32, 44, 62, 95],
    [28, 34, 44, 60, 85, 125],
  ],
  Other: [
    [4, 5.5, 7.5, 11, 17, 28],
    [6, 8, 10.5, 15, 23, 37],
    [8, 10, 13.5, 19, 29, 46],
    [10, 12.5, 16.5, 23, 35, 55],
    [13, 16.5, 21, 29, 44, 68],
    [18, 22.5, 29, 40, 60, 92],
  ],
};

// Demo cards are the standard grid scaled by a factor (rounded to $0.25). Real cards can list their own grids.
const scaled = (factor) =>
  Object.fromEntries(Object.entries(STANDARD).map(([segment, grid]) => [segment, grid.map((row) => row.map((v) => Math.round(v * factor * 4) / 4))]));

export const RATE_CARDS = [
  { id: 'rc1', name: 'Rate Card 1', description: 'Standard pricing', rates: scaled(1) },
  { id: 'rc2', name: 'Rate Card 2', description: 'Preferred clients (10% below standard)', rates: scaled(0.9) },
  { id: 'rc3', name: 'Rate Card 3', description: 'Volume and strategic accounts (20% below standard)', rates: scaled(0.8) },
  { id: 'rc4', name: 'Rate Card 4', description: 'Rush turnaround (20% above standard)', rates: scaled(1.2) },
  { id: 'rc5', name: 'Rate Card 5', description: 'Hard-to-reach audiences (40% above standard)', rates: scaled(1.4) },
];

export const DEFAULT_RATE_CARD = RATE_CARDS[0].id;

export const rateCardById = (id) => RATE_CARDS.find((c) => c.id === id) || RATE_CARDS[0];

const positive = (value) => {
  if (value === '' || value === null || value === undefined) return NaN;
  const n = Number(value);
  return n > 0 ? n : NaN;
};

export const loiBandIndex = (loi) => {
  const v = positive(loi);
  return Number.isNaN(v) ? -1 : LOI_BANDS.findIndex((max) => v <= max);
};

export const irBandIndex = (ir) => {
  const v = positive(ir);
  return Number.isNaN(v) || v > 100 ? -1 : IR_BANDS.findIndex((min) => v >= min);
};

// Suggested CPI for one target group, or null when LOI / IR are missing or outside the card.
export const suggestCpi = ({ rateCardId, segment, loi, ir }) => {
  const row = loiBandIndex(loi);
  const col = irBandIndex(ir);
  if (row < 0 || col < 0) return null;
  const grid = rateCardById(rateCardId).rates[segment];
  return grid ? grid[row][col] : null;
};
