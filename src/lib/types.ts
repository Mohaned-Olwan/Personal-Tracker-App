export type Profile = {
  user_id: string;
  name: string | null;
  dob: string | null;
  height_cm: number | null;
  calories_target: number | null;
  protein_target: number | null;
  updated_at?: string | null;
};

export type Meal = {
  id: string;
  log_date: string;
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
};

export type SleepRow = {
  id?: string;
  log_date: string;
  sleep_start_time: string | null;
  sleep_hours: number | null;
};

export type Habit = { id: string; habit_name: string; is_active: boolean; created_at: string };
export type HabitLog = { id?: string; habit_id: string; log_date: string; completed: boolean };

export type HabitToStop = {
  id: string;
  habit_name: string;
  goal_days: number | null;
  is_active: boolean;
  created_at: string;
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
  created_at: string;
};

export type Note = {
  id: string;
  note_subject: string;
  note: string;
  date_created: string;
  last_modified: string;
};
