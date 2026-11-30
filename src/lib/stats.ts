import { addDays, diffDays, today, toYMD } from './date';
import { PRAYERS, type HabitStopLog, type HabitToStop, type PrayerRow } from './types';

export const prayersDone = (r?: Partial<PrayerRow> | null) =>
  r ? PRAYERS.reduce((n, p) => n + (r[p.key] ? 1 : 0), 0) : 0;

/**
 * Consecutive days with all 5 prayers. Today counts if already complete;
 * an incomplete today doesn't break the streak (the day isn't over).
 */
export function prayerStreak(rows: PrayerRow[], excused: Set<string> = new Set()): number {
  const full = new Set(rows.filter((r) => prayersDone(r) === 5).map((r) => r.log_date));
  let d = today();
  if (!full.has(d)) d = addDays(d, -1);
  let n = 0;
  // Period days are excused: they neither count nor break the streak.
  for (let guard = 0; guard < 400; guard++) {
    if (excused.has(d)) {
      d = addDays(d, -1);
      continue;
    }
    if (!full.has(d)) break;
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/**
 * Clean streak for a habit you're quitting = days since the last slip
 * (or since you started tracking it). A day marked "Slipped" resets it to 0.
 */
export function cleanStreak(habit: HabitToStop, logs: HabitStopLog[]): number {
  const t = today();
  const slips = logs
    .filter((l) => l.habit_id === habit.id && (!l.stayed_clean || l.slip_count > 0))
    .map((l) => l.log_date)
    .sort();
  const lastSlip = slips[slips.length - 1];
  if (lastSlip) return Math.max(0, diffDays(t, lastSlip));
  const startCandidates = [toYMD(new Date(habit.created_at))];
  const firstLog = logs.filter((l) => l.habit_id === habit.id).map((l) => l.log_date).sort()[0];
  if (firstLog) startCandidates.push(addDays(firstLog, -1));
  const start = startCandidates.sort()[0];
  return Math.max(0, diffDays(t, start));
}

export const sum = <T,>(arr: T[], f: (x: T) => number) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);

export function fmtMoney(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const s = abs >= 1000 ? abs.toLocaleString('en-US', { maximumFractionDigits: 0 }) : abs.toFixed(abs % 1 ? 2 : 0);
  return `${sign}${s}`;
}

export function fmtCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${Math.round(n / 1000)}k`;
  if (abs >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}
