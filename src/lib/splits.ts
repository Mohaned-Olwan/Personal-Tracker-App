import type { ExRow } from './exercises';

export type SplitExercise = { id?: string; name: string; sets?: number; reps?: string };
export type SplitDay = { id: string; name: string; rest?: boolean; exercises: SplitExercise[] };
export type Split = {
  id: string;
  name: string;
  days: SplitDay[];
  is_active: boolean;
  last_day_id: string | null;
  last_day_date: string | null;
};

export const dayId = () => Math.random().toString(36).slice(2, 9);

/** The day after the last one you trained (rest days included), so the log tab can suggest today's workout. */
export function suggestedDay(s: Split, today: string): SplitDay | null {
  if (!s.days.length) return null;
  const i = s.days.findIndex((d) => d.id === s.last_day_id);
  if (i < 0) return s.days[0];
  if (s.last_day_date === today) return s.days[i];
  return s.days[(i + 1) % s.days.length];
}

type Tpl = { name: string; desc: string; days: { name: string; rest?: boolean; ex?: string[] }[] };
/** Starter splits. Exercise names are looked up in the library; anything not found is skipped. */
export const SPLIT_TEMPLATES: Tpl[] = [
  { name: 'Push / Pull / Legs', desc: '6 days a week, or 3 days repeating', days: [
    { name: 'Push', ex: ['Barbell Bench Press', 'Dumbbell Incline Bench Press', 'Dumbbell Seated Shoulder Press', 'Dumbbell Lateral Raise', 'Cable Pushdown'] },
    { name: 'Pull', ex: ['Pull-Up', 'Barbell Bent Over Row', 'Cable Seated Row', 'Dumbbell Rear Fly', 'Barbell Curl'] },
    { name: 'Legs', ex: ['Barbell Full Squat', 'Barbell Romanian Deadlift', 'Lever Leg Extension', 'Lever Lying Leg Curl', 'Lever Standing Calf Raise'] },
    { name: 'Rest', rest: true },
  ] },
  { name: 'Upper / Lower', desc: '4 days a week', days: [
    { name: 'Upper A', ex: ['Barbell Bench Press', 'Barbell Bent Over Row', 'Dumbbell Seated Shoulder Press', 'Cable Lat Pulldown Full Range Of Motion', 'Dumbbell Biceps Curl'] },
    { name: 'Lower A', ex: ['Barbell Full Squat', 'Barbell Romanian Deadlift', 'Lever Leg Extension', 'Lever Standing Calf Raise'] },
    { name: 'Rest', rest: true },
    { name: 'Upper B', ex: ['Dumbbell Incline Bench Press', 'Pull-Up', 'Dumbbell Lateral Raise', 'Cable Seated Row', 'Cable Pushdown'] },
    { name: 'Lower B', ex: ['Barbell Deadlift', 'Dumbbell Lunge', 'Lever Lying Leg Curl', 'Lever Seated Calf Raise'] },
    { name: 'Rest', rest: true },
    { name: 'Rest', rest: true },
  ] },
  { name: 'Full body 3x', desc: '3 days a week, great for beginners', days: [
    { name: 'Full body A', ex: ['Barbell Full Squat', 'Barbell Bench Press', 'Barbell Bent Over Row', 'Plank'] },
    { name: 'Rest', rest: true },
    { name: 'Full body B', ex: ['Barbell Deadlift', 'Dumbbell Seated Shoulder Press', 'Pull-Up', 'Dumbbell Lunge'] },
    { name: 'Rest', rest: true },
    { name: 'Full body C', ex: ['Dumbbell Goblet Squat', 'Dumbbell Incline Bench Press', 'Cable Seated Row', 'Dumbbell Biceps Curl'] },
    { name: 'Rest', rest: true },
    { name: 'Rest', rest: true },
  ] },
  { name: 'Body-part split', desc: '5 days, one muscle group a day', days: [
    { name: 'Chest', ex: ['Barbell Bench Press', 'Dumbbell Incline Bench Press', 'Cable Middle Fly', 'Push-Up'] },
    { name: 'Back', ex: ['Barbell Deadlift', 'Pull-Up', 'Barbell Bent Over Row', 'Cable Seated Row'] },
    { name: 'Shoulders', ex: ['Dumbbell Seated Shoulder Press', 'Dumbbell Lateral Raise', 'Dumbbell Rear Fly', 'Barbell Upright Row'] },
    { name: 'Legs', ex: ['Barbell Full Squat', 'Barbell Romanian Deadlift', 'Lever Leg Extension', 'Lever Standing Calf Raise'] },
    { name: 'Arms', ex: ['Barbell Curl', 'Cable Pushdown', 'Dumbbell Hammer Curl', 'Dumbbell Seated Triceps Extension'] },
    { name: 'Rest', rest: true },
    { name: 'Rest', rest: true },
  ] },
];

export function fromTemplate(t: Tpl, rows: ExRow[] | null): SplitDay[] {
  const byName = new Map((rows ?? []).map((r) => [r[1].toLowerCase(), r]));
  return t.days.map((d) => ({
    id: dayId(),
    name: d.name,
    rest: d.rest,
    exercises: (d.ex ?? []).flatMap((n) => {
      const r = byName.get(n.toLowerCase());
      return r ? [{ id: r[0], name: r[1], sets: 3, reps: '8-12' }] : [{ name: n, sets: 3, reps: '8-12' }];
    }),
  }));
}
