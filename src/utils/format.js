const pad = (n) => String(n).padStart(2, '0');

const toDate = (value) => (value instanceof Date ? value : new Date(value));

// "2026-10-08" -> local Date at midnight (avoids the UTC shift of new Date('YYYY-MM-DD')).
export const parseYmd = (ymd) => {
  if (!ymd) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const toYmd = (value) => {
  const d = toDate(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const todayYmd = () => toYmd(new Date());

// "2026-12-17" + 2 months -> "2027-02-17". A day the target month does not have becomes its last day.
export const addMonths = (ymd, months) => {
  const d = parseYmd(ymd);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate();
  return toYmd(new Date(d.getFullYear(), d.getMonth() + months, Math.min(d.getDate(), lastDay)));
};

// Value for <input type="datetime-local">: local "YYYY-MM-DDTHH:mm".
export const toDateTimeInput = (value) => {
  const d = toDate(value);
  return `${toYmd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// 10/08/2026 (month/day/year, as the reference tables show)
export const formatDate = (value) => {
  if (!value) return '';
  const d = typeof value === 'string' && value.length === 10 ? parseYmd(value) : toDate(value);
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}`;
};

export const formatTime12 = (value) => {
  const d = toDate(value);
  const h = d.getHours();
  return `${pad(h % 12 || 12)}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
};

export const formatDateTime = (value) => (value ? `${formatDate(value)} ${formatTime12(value)}` : '');

// 2026-10-08 14:13 (change log "When" column)
export const formatLogWhen = (value) => {
  const d = toDate(value);
  return `${toYmd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// 8 Oct 2026, 02:13 pm (change log summary suffix)
export const formatLogStamp = (value) => {
  const d = toDate(value);
  const month = d.toLocaleString('en-US', { month: 'short' });
  return `${d.getDate()} ${month} ${d.getFullYear()}, ${formatTime12(d).toLowerCase()}`;
};

export const fixed2 = (n) => (Number.isFinite(n) ? n.toFixed(2) : '0.00');

export const percent = (num, den) => (den > 0 ? (num / den) * 100 : 0);
