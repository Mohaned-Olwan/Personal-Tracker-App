// Body maths (mirrors the edge function so numbers match what the coach sees).
import { ageOn } from './date';
import type { Activity, Gender } from './types';

export const ACTIVITY: { value: Activity; label: string; desc: string; factor: number }[] = [
  { value: 'low', label: 'Low', desc: 'Desk job / shifts sitting, little or no training', factor: 1.2 },
  { value: 'medium', label: 'Medium', desc: 'Training 3–4×/week, or on your feet a lot', factor: 1.55 },
  { value: 'high', label: 'High', desc: 'Hard training 5–6×/week or a physical job', factor: 1.725 },
];

export function calcBmi(weightKg?: number | null, heightCm?: number | null): number | null {
  if (!weightKg || !heightCm) return null;
  return Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
}

export function bmiCategory(bmi: number | null): string {
  if (bmi == null) return '';
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Normal';
  if (bmi < 30) return 'Overweight';
  return 'Obese';
}

/** Mifflin-St Jeor resting energy (kcal/day). */
export function calcBmr(w?: number | null, h?: number | null, dob?: string | null, sex?: Gender | null): number | null {
  if (!w || !h || !dob || !sex) return null;
  const age = ageOn(dob);
  return Math.round(10 * w + 6.25 * h - 5 * age + (sex === 'male' ? 5 : -161));
}

/** Maintenance calories = BMR × activity factor. */
export function calcTdee(bmr: number | null, activity?: Activity | null): number | null {
  const f = ACTIVITY.find((a) => a.value === activity)?.factor;
  return bmr && f ? Math.round(bmr * f) : null;
}

/** Daily water target from body stats: ~35 ml per kg, more if active; a sensible default without a weight. */
export function waterGoal(weightKg: number | null, gender: Gender | null, activity: Activity | null): number {
  const base = weightKg ? weightKg * 35 : gender === 'female' ? 2000 : 2500;
  const extra = activity === 'high' ? 500 : activity === 'medium' ? 250 : 0;
  return Math.min(4500, Math.max(1500, Math.round((base + extra) / 250) * 250));
}
