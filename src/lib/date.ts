// All dates are LOCAL calendar dates in YYYY-MM-DD. Never use toISOString() for
// log_date: it converts to UTC and shifts the day for anyone east/west of GMT.

const pad = (n: number) => String(n).padStart(2, '0');

export function toYMD(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromYMD(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/**
 * "Day start hour": with 4, anything logged before 04:00 still counts as the
 * previous day — so a night shift doesn't split one day into two.
 * Set from the user's profile on login (see lib/auth.tsx).
 */
let DAY_START_HOUR = 0;
export function setDayStartHour(h: number) {
  DAY_START_HOUR = Math.max(0, Math.min(12, Math.round(h || 0)));
}

export function today(): string {
  return toYMD(new Date(Date.now() - DAY_START_HOUR * 3_600_000));
}

/** Age in whole years on a given day. */
export function ageOn(dob: string, on: string = today()): number {
  const [y, m, d] = dob.split('-').map(Number);
  const [ty, tm, td] = on.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function addDays(ymd: string, n: number): string {
  const d = fromYMD(ymd);
  d.setDate(d.getDate() + n);
  return toYMD(d);
}

/** Inclusive list of the last `n` days ending at `end` (oldest first). */
export function lastNDays(n: number, end: string = today()): string[] {
  return Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));
}

export function diffDays(a: string, b: string): number {
  return Math.round((fromYMD(a).getTime() - fromYMD(b).getTime()) / 86_400_000);
}

export function isValidYMD(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return toYMD(fromYMD(s)) === s;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function weekday(ymd: string): string {
  return DAYS[fromYMD(ymd).getDay()];
}

export function prettyDate(ymd: string): string {
  const t = today();
  if (ymd === t) return 'Today';
  if (ymd === addDays(t, -1)) return 'Yesterday';
  if (ymd === addDays(t, 1)) return 'Tomorrow';
  const d = fromYMD(ymd);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}${
    d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''
  }`;
}

export function prettyDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function startOfMonth(ymd: string = today()): string {
  const d = fromYMD(ymd);
  return toYMD(new Date(d.getFullYear(), d.getMonth(), 1));
}

/** A money month that starts on `startDay` (1-28), e.g. salary day 25 → 25 Nov – 24 Dec. */
export function fiscalMonth(startDay = 1, ymd: string = today()): { start: string; end: string } {
  const d = fromYMD(ymd);
  const sd = Math.min(28, Math.max(1, startDay || 1));
  const start = d.getDate() >= sd ? new Date(d.getFullYear(), d.getMonth(), sd) : new Date(d.getFullYear(), d.getMonth() - 1, sd);
  const next = new Date(start.getFullYear(), start.getMonth() + 1, sd);
  return { start: toYMD(start), end: addDays(toYMD(next), -1) };
}

/** "23:30" or "23:30:00" -> "23:30:00"; returns null if invalid. */
export function normalizeTime(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}:00`;
}
