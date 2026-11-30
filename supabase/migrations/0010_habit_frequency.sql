-- Habit schedules: every day, N times a week, or specific weekdays. Additive only.
alter table public.habits
  add column if not exists frequency      text     not null default 'daily' check (frequency in ('daily','weekly','days')),
  add column if not exists times_per_week smallint check (times_per_week is null or times_per_week between 1 and 7),
  add column if not exists days_of_week   smallint[] not null default '{}'; -- 0 = Sunday … 6 = Saturday
