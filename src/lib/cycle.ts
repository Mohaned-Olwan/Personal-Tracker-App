/**
 * Menstrual cycle predictions.
 *
 * How it works:
 *  - A cycle runs from day 1 of one period to the day before the next.
 *  - Cycle length = average gap between your logged period starts (last 6),
 *    or the length you set if there isn't enough history yet.
 *  - Next period  = last start + cycle length.
 *  - Ovulation    ≈ 14 days BEFORE the next period (the luteal phase is the stable part).
 *  - Fertile window = 5 days before ovulation → 1 day after.
 * Predictions are estimates; they get better the more periods are logged.
 */
import { addDays, diffDays, today } from './date';
import type { PeriodCycle } from './types';

export type DayKind = 'period' | 'predicted' | 'fertile' | 'ovulation' | null;
export type Phase = 'Menstrual' | 'Follicular' | 'Ovulation' | 'Luteal';

export type CycleInfo = {
  avgCycle: number;
  avgPeriod: number;
  lastStart: string | null;
  cycleDay: number | null;
  ongoing: PeriodCycle | null;
  nextStart: string | null;
  daysUntilNext: number | null;
  lateBy: number;
  ovulation: string | null;
  fertileStart: string | null;
  fertileEnd: string | null;
  phase: Phase | null;
  usedHistory: boolean;
};

export function analyze(cycles: PeriodCycle[], defaultCycle: number, defaultPeriod: number, t = today()): CycleInfo {
  const asc = [...cycles].filter((c) => c.start_date <= t).sort((a, b) => a.start_date.localeCompare(b.start_date));

  const gaps: number[] = [];
  for (let i = 1; i < asc.length; i++) {
    const g = diffDays(asc[i].start_date, asc[i - 1].start_date);
    if (g >= 15 && g <= 60) gaps.push(g);
  }
  const recentGaps = gaps.slice(-6);
  const usedHistory = recentGaps.length >= 2;
  const avgCycle = usedHistory ? Math.round(recentGaps.reduce((a, b) => a + b, 0) / recentGaps.length) : defaultCycle;

  const lens = asc.filter((c) => c.end_date).map((c) => diffDays(c.end_date!, c.start_date) + 1).filter((n) => n >= 1 && n <= 15).slice(-6);
  const avgPeriod = lens.length ? Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) : defaultPeriod;

  const last = asc[asc.length - 1] ?? null;
  if (!last) {
    return { avgCycle, avgPeriod, lastStart: null, cycleDay: null, ongoing: null, nextStart: null, daysUntilNext: null, lateBy: 0, ovulation: null, fertileStart: null, fertileEnd: null, phase: null, usedHistory };
  }

  const cycleDay = diffDays(t, last.start_date) + 1;
  const ongoing = !last.end_date && cycleDay <= Math.max(avgPeriod, 10) ? last : null;
  const nextStart = addDays(last.start_date, avgCycle);
  const daysUntilNext = diffDays(nextStart, t);
  const lateBy = daysUntilNext < 0 ? -daysUntilNext : 0;
  const ovulation = addDays(nextStart, -14);
  const fertileStart = addDays(ovulation, -5);
  const fertileEnd = addDays(ovulation, 1);

  const periodEnd = last.end_date ?? addDays(last.start_date, avgPeriod - 1);
  let phase: Phase;
  if (t <= periodEnd) phase = 'Menstrual';
  else if (t < fertileStart) phase = 'Follicular';
  else if (t <= fertileEnd) phase = 'Ovulation';
  else phase = 'Luteal';

  return { avgCycle, avgPeriod, lastStart: last.start_date, cycleDay, ongoing, nextStart, daysUntilNext, lateBy, ovulation, fertileStart, fertileEnd, phase, usedHistory };
}

/** Classify every day in [from, to] for the calendar (logged periods + 3 predicted cycles). */
export function dayMap(cycles: PeriodCycle[], info: CycleInfo, from: string, to: string, t = today()): Map<string, DayKind> {
  const map = new Map<string, DayKind>();
  const put = (d: string, k: DayKind) => {
    if (d < from || d > to) return;
    const cur = map.get(d);
    if (cur === 'period') return; // logged always wins
    if (cur === 'ovulation' && k === 'fertile') return;
    map.set(d, k);
  };

  for (const c of cycles) {
    const end = c.end_date ?? (c.start_date <= t ? minDate(addDays(c.start_date, info.avgPeriod - 1), t) : c.start_date);
    for (let d = c.start_date; d <= end; d = addDays(d, 1)) put(d, 'period');
  }

  if (info.nextStart) {
    for (let k = 0; k < 3; k++) {
      const start = addDays(info.nextStart, k * info.avgCycle);
      const ov = addDays(start, -14);
      for (let d = addDays(ov, -5); d <= addDays(ov, 1); d = addDays(d, 1)) if (d >= (info.lastStart ?? '')) put(d, d === ov ? 'ovulation' : 'fertile');
      for (let i = 0; i < info.avgPeriod; i++) {
        const d = addDays(start, i);
        if (d > t) put(d, 'predicted');
      }
    }
  }
  return map;
}

const minDate = (a: string, b: string) => (a < b ? a : b);

export const SYMPTOMS: { key: string; label: string }[] = [
  { key: 'cramps', label: 'Cramps' },
  { key: 'headache', label: 'Headache' },
  { key: 'bloating', label: 'Bloating' },
  { key: 'acne', label: 'Acne' },
  { key: 'fatigue', label: 'Fatigue' },
  { key: 'tender_breasts', label: 'Tender breasts' },
  { key: 'back_pain', label: 'Back pain' },
  { key: 'cravings', label: 'Cravings' },
  { key: 'nausea', label: 'Nausea' },
];

export const MOODS = ['great', 'good', 'ok', 'low', 'irritable', 'anxious'] as const;
export const FLOWS = ['spotting', 'light', 'medium', 'heavy'] as const;

export const CYCLE_COLORS = { period: '#F43F5E', fertile: '#38BDF8', ovulation: '#0EA5E9' };
