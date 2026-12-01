export type Gender = 'male' | 'female';
export type Religion = 'muslim' | 'christian' | 'jewish' | 'other' | 'prefer_not_to_say';
export type Activity = 'low' | 'medium' | 'high';
export type GoalType = 'cut' | 'bulk' | 'recomp' | 'maintain';
export const GOAL_LABELS: Record<GoalType, string> = { cut: 'Fat loss', bulk: 'Lean bulk', recomp: 'Recomp', maintain: 'Maintain' };

export const RELIGIONS: { value: Religion; label: string }[] = [
  { value: 'muslim', label: 'Muslim' },
  { value: 'christian', label: 'Christian' },
  { value: 'jewish', label: 'Jewish' },
  { value: 'other', label: 'Other' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export type Profile = {
  user_id: string;
  name: string | null;
  dob: string | null;
  height_cm: number | null;
  calories_target: number | null;
  protein_target: number | null;
  updated_at?: string | null;
  // v2
  gender: Gender | null;
  religion: Religion | null;
  timezone: string;
  day_start_hour: number;
  activity_level: Activity | null;
  target_weight_kg: number | null;
  target_date: string | null;
  bmi: number | null;
  targets_source: 'ai' | 'manual';
  plan_summary: string | null;
  plan_updated_at: string | null;
  measurements_enabled: boolean;
  theme: string;
  period_length_days: number;
  cycle_length_days: number;
  ai_include_period: boolean;
  goal_type: GoalType | null;
  // reminders
  notif_prayers: boolean;
  notif_food: boolean;
  notif_weight: boolean;
  food_reminder_times: string[];
  wake_time: string;
  latitude: number | null;
  longitude: number | null;
  // v3
  hidden_tabs: string[];
  // bank SMS (optional)
  sms_enabled: boolean;
  sms_senders: string[];
  money_month_start: number;
  currency: string;
  insights_start_date: string | null;
  intro_seen: boolean;
  water_goal_ml: number;
  water_interval_min: number;
  notif_water: boolean;
  notif_tasks: boolean;
  notif_habits: boolean;
  notif_meds: boolean;
  glass_effect: boolean;
  fitness_goal: boolean;
  trains_gym: boolean;
};

/** Targets count as "set" once Kai or the user has saved a plan. */
export const hasGoals = (p: Profile | null) => !!p?.plan_updated_at;

/** A profile is "complete" once the v2 onboarding fields exist. */
export const isProfileComplete = (p: Profile | null) =>
  !!p && !!p.name && !!p.dob && !!p.gender && !!p.religion && (p.fitness_goal === false || (!!p.height_cm && !!p.activity_level));

export type BodyLog = {
  id?: string;
  log_date: string;
  weight_kg: number | null;
  l_arm_cm: number | null;
  r_arm_cm: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  l_thigh_cm: number | null;
  r_thigh_cm: number | null;
  note?: string | null;
};

export const MEASUREMENTS: { key: keyof BodyLog; label: string }[] = [
  { key: 'chest_cm', label: 'Chest' },
  { key: 'waist_cm', label: 'Waist' },
  { key: 'l_arm_cm', label: 'L arm' },
  { key: 'r_arm_cm', label: 'R arm' },
  { key: 'l_thigh_cm', label: 'L thigh' },
  { key: 'r_thigh_cm', label: 'R thigh' },
];

export type PeriodCycle = { id: string; start_date: string; end_date: string | null };
export type Flow = 'spotting' | 'light' | 'medium' | 'heavy';
export type PeriodDayLog = {
  id?: string;
  log_date: string;
  flow: Flow | null;
  symptoms: string[];
  mood: string | null;
  note: string | null;
};

export type CoachPlan = {
  goal_type: GoalType | null;
  calories_target: number;
  protein_target: number;
  carbs_target: number | null;
  fat_target: number | null;
  weekly_change_kg: number | null;
  target_weight_kg: number | null;
  target_date: string | null;
  activity_level: Activity | null;
  summary: string;
  bmi: number | null;
  bmr: number | null;
  tdee: number | null;
};

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack_1' | 'snack_2' | 'snack_3' | 'pre_workout' | 'post_workout' | 'supplements';

/** Display order on the Food screen. */
export const MEAL_TYPES: { value: MealType; label: string; icon: string }[] = [
  { value: 'breakfast', label: 'Breakfast', icon: 'sunny-outline' },
  { value: 'snack_1', label: 'Snack 1', icon: 'cafe-outline' },
  { value: 'lunch', label: 'Lunch', icon: 'restaurant-outline' },
  { value: 'snack_2', label: 'Snack 2', icon: 'nutrition-outline' },
  { value: 'pre_workout', label: 'Pre-workout', icon: 'flash-outline' },
  { value: 'post_workout', label: 'Post-workout', icon: 'barbell-outline' },
  { value: 'dinner', label: 'Dinner', icon: 'moon-outline' },
  { value: 'snack_3', label: 'Snack 3', icon: 'ice-cream-outline' },
  { value: 'supplements', label: 'Supplements', icon: 'medical-outline' },
];

/** Sensible default by clock time (user can change it). */
export function guessMealType(d = new Date()): MealType {
  const h = d.getHours();
  if (h >= 5 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 18 && h < 22) return 'dinner';
  return h >= 16 && h < 18 ? 'snack_2' : 'snack_3';
}

export type Meal = {
  id: string;
  log_date: string;
  meal_type: MealType | null;
  meal_name: string;
  calories: number;
  protein: number;
  carb: number;
  fat: number;
  ai_estimated: boolean;
  created_at: string;
};

export type PrayerKey = 'fajr' | 'duhr' | 'asr' | 'maghreb' | 'ishaa';
export const PRAYERS: { key: PrayerKey; label: string }[] = [
  { key: 'fajr', label: 'Fajr' },
  { key: 'duhr', label: 'Duhr' },
  { key: 'asr', label: 'Asr' },
  { key: 'maghreb', label: 'Maghreb' },
  { key: 'ishaa', label: 'Ishaa' },
];
export type PrayerRow = { id?: string; log_date: string } & Record<PrayerKey, boolean>;

export type TrainingSet = {
  id: string;
  log_date: string;
  exercise_name: string;
  weight: number;
  reps: number;
  created_at: string;
  exercise_id?: string | null;
  /** timed exercises (cardio, planks) */
  duration_min?: number | null;
  distance_km?: number | null;
};

export type SleepRow = {
  id?: string;
  log_date: string;
  sleep_start_time: string | null;
  sleep_hours: number | null;
};

export type Habit = {
  id: string;
  habit_name: string;
  is_active: boolean;
  created_at: string;
  color: string;
  icon: string;
  goal_type: 'check' | 'count';
  target_count: number | null;
  unit: string | null;
  sort_order: number;
  reminder_time: string | null; // 'HH:MM:SS' from Postgres
  reminder_offset_min: number;
  frequency: 'daily' | 'weekly' | 'days';
  times_per_week: number | null;
  days_of_week: number[];
};
export type HabitLog = {
  id?: string;
  habit_id: string;
  log_date: string;
  completed: boolean;
  count?: number | null;
  note?: string | null;
};
export type HabitStreak = {
  habit_id: string;
  current_streak: number;
  best_streak: number;
  last_completed: string | null;
  total_completed: number;
  days_tracked: number;
};

export type HabitToStop = {
  id: string;
  habit_name: string;
  goal_days: number | null;
  is_active: boolean;
  created_at: string;
  color?: string;
  icon?: string;
};
export type HabitStopLog = {
  id?: string;
  habit_id: string;
  log_date: string;
  stayed_clean: boolean;
  slip_count: number;
  trigger_note: string | null;
};

export type Priority = 'low' | 'medium' | 'high';
export type Task = {
  id: string;
  title: string;
  notes: string | null;
  category: string | null;
  priority: Priority;
  due_date: string | null;
  due_time: string | null;
  important: boolean;
  urgent: boolean;
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
};

export type FinanceRow = {
  id: string;
  log_date: string;
  income: number;
  expenses: number;
  note: string | null;
  wallet_id?: string | null;
  orig_amount?: number | null;
  orig_currency?: string | null;
  fx_rate?: number | null;
  created_at: string;
};

export type MoneyInbox = {
  id: string;
  source: 'android' | 'ios' | 'paste';
  sender: string | null;
  preview: string | null;
  direction: 'in' | 'out' | null;
  amount: number | null;
  currency: string | null;
  merchant: string | null;
  card: string | null;
  /** own transfers: the card/account the money went to */
  to_card?: string | null;
  kind: string | null;
  occurred_at: string;
  parser: string | null;
  status: 'pending' | 'added' | 'dismissed' | 'unparsed' | 'ignored';
  finance_id: string | null;
  wallet_id?: string | null;
  created_at: string;
};

export type ChecklistItem = { id: string; text: string; done: boolean };
export type Note = {
  id: string;
  note_subject: string;
  note: string;
  date_created: string;
  last_modified: string;
  // Keep-style
  is_checklist: boolean;
  checklist: ChecklistItem[];
  is_pinned: boolean;
  is_archived: boolean;
  color: string;
  labels: string[];
  reminder_at: string | null;
  deleted_at: string | null;
};

export type WaterLog = { id: string; log_date: string; amount_ml: number; created_at: string };

export type Medication = {
  id: string;
  name: string;
  dose: string | null;
  times: string[]; // 'HH:MM'
  color: string;
  notes: string | null;
  is_active: boolean;
  start_date: string;
  end_date: string | null;
};
export type MedLog = { id: string; med_id: string; log_date: string; slot_time: string; taken_at: string };

export type Debt = {
  id: string;
  person: string;
  amount: number;
  direction: 'i_owe' | 'owed_to_me';
  note: string | null;
  due_date: string | null;
  is_settled: boolean;
  settled_at: string | null;
  created_at: string;
  /** money entry made when this was settled into the balance */
  finance_id?: string | null;
};

/** "HH:MM:SS" | "HH:MM" → "HH:MM" */
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);
