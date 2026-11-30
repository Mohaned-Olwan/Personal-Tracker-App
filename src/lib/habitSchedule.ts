/**
 * Habit schedules
 *  - daily  : every day
 *  - weekly : N times a week, any days (e.g. gym 4×/week)
 *  - days   : specific weekdays (e.g. Sun, Tue, Thu)
 * Weeks run Monday → Sunday. Weekdays use JS numbering: 0 = Sunday … 6 = Saturday.
 */
import { addDays, fromYMD } from './date';
import type { Habit } from './types';

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // how we display them

export const freqOf = (h: Pick<Habit, 'frequency'>) => h.frequency ?? 'daily';
export const weekStartOf = (ymd: string) => addDays(ymd, -((fromYMD(ymd).getDay() + 6) % 7));

/** Is the habit meant to happen on this weekday at all? (weekly habits: any day) */
export function isScheduled(h: Habit, ymd: string): boolean {
  if (freqOf(h) !== 'days') return true;
  const days = h.days_of_week ?? [];
  return !days.length || days.includes(fromYMD(ymd).getDay());
}

/** How many times it was done in the week containing ymd (up to and including `upTo`). */
export function weekCount(ymd: string, doneOn: (d: string) => boolean, upTo = addDays(weekStartOf(ymd), 6)): number {
  const start = weekStartOf(ymd);
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    if (d > upTo) break;
    if (doneOn(d)) n++;
  }
  return n;
}

/**
 * Does it count as "on today's list"? Daily/days: when scheduled. Weekly: until this
 * week's target is met (and on the day you did it, so it still shows as done).
 */
export function isDueOn(h: Habit, ymd: string, doneOn: (d: string) => boolean): boolean {
  const f = freqOf(h);
  if (f === 'weekly') {
    if (doneOn(ymd)) return true;
    return weekCount(ymd, doneOn, addDays(ymd, -1)) < (h.times_per_week ?? 3);
  }
  return isScheduled(h, ymd);
}

export type StreakInfo = { current: number; best: number; unit: 'day' | 'week'; rate: number };

/**
 * Streaks that respect the schedule:
 *  - daily: consecutive days; days-of-week: consecutive scheduled days (others are skipped);
 *  - weekly: consecutive weeks that hit the target.
 * Today / this week never breaks a streak before it's over.
 */
export function habitStreak(h: Habit, doneOn: (d: string) => boolean, today: string, since: string): StreakInfo {
  const f = freqOf(h);
  if (f === 'weekly') {
    const target = h.times_per_week ?? 3;
    const thisWeek = weekStartOf(today);
    const weeks: boolean[] = []; // oldest → newest, excluding the current week
    for (let w = weekStartOf(since); w < thisWeek; w = addDays(w, 7)) weeks.push(weekCount(w, doneOn) >= target);
    const curMet = weekCount(today, doneOn, today) >= target;
    let current = curMet ? 1 : 0;
    for (let i = weeks.length - 1; i >= 0 && weeks[i]; i--) current++;
    let best = 0;
    let run = 0;
    for (const ok of [...weeks, curMet]) {
      run = ok ? run + 1 : 0;
      best = Math.max(best, run);
    }
    const rate = weeks.length ? weeks.filter(Boolean).length / weeks.length : curMet ? 1 : 0;
    return { current, best, unit: 'week', rate };
  }
  // daily / specific days
  const sched: string[] = [];
  for (let d = since; d <= today; d = addDays(d, 1)) if (isScheduled(h, d)) sched.push(d);
  let i = sched.length - 1;
  if (i >= 0 && sched[i] === today && !doneOn(today)) i--; // today isn't over yet
  let current = 0;
  for (; i >= 0 && doneOn(sched[i]); i--) current++;
  let best = 0;
  let run = 0;
  for (const d of sched) {
    run = doneOn(d) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const past = sched.filter((d) => d < today);
  const rate = past.length ? past.filter(doneOn).length / past.length : 0;
  return { current, best, unit: 'day', rate };
}

/** "Every day" · "4× a week" · "Sun, Tue, Thu" */
export function scheduleLabel(h: Habit): string {
  const f = freqOf(h);
  if (f === 'weekly') return `${h.times_per_week ?? 3}× a week`;
  if (f === 'days') {
    const days = h.days_of_week ?? [];
    if (!days.length || days.length === 7) return 'Every day';
    if ([1, 2, 3, 4, 5].every((d) => days.includes(d)) && days.length === 5) return 'Weekdays';
    return WEEK_ORDER.filter((d) => days.includes(d)).map((d) => WEEKDAYS[d]).join(', ');
  }
  return 'Every day';
}

