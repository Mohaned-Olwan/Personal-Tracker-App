-- =====================================================================
-- Personal Tracker v2 migration
-- Applied via Supabase MCP on 2026-11-29. Safe to re-run (IF NOT EXISTS).
-- =====================================================================

-- ---------- helper: updated_at trigger ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- =====================================================================
-- 1) PROFILES — identity, day boundary, goals, settings
-- =====================================================================
alter table public.profiles
  add column if not exists gender              text,
  add column if not exists religion            text,
  add column if not exists timezone            text     not null default 'Africa/Cairo',
  add column if not exists day_start_hour      smallint not null default 0,      -- 4 = "today" starts 04:00 (night shift)
  add column if not exists activity_level      text,
  add column if not exists target_weight_kg    numeric(5,2),
  add column if not exists target_date         date,
  add column if not exists bmi                 numeric(5,2),                      -- written by app from latest weight + height
  add column if not exists targets_source      text     not null default 'manual',-- 'ai' | 'manual'
  add column if not exists plan_summary        text,                              -- AI's agreed plan, shown in Settings
  add column if not exists plan_updated_at     timestamptz,
  add column if not exists measurements_enabled boolean not null default true,    -- off = weight only
  add column if not exists theme               text     not null default 'onyx',
  add column if not exists period_length_days  smallint not null default 5,
  add column if not exists cycle_length_days   smallint not null default 28,
  add column if not exists ai_include_period   boolean  not null default true;  -- coach may read period data

do $$ begin
  alter table public.profiles add constraint profiles_gender_chk
    check (gender is null or gender in ('male','female'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_religion_chk
    check (religion is null or religion in ('muslim','christian','jewish','other','prefer_not_to_say'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_activity_chk
    check (activity_level is null or activity_level in ('low','medium','high'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_day_start_chk check (day_start_hour between 0 and 12);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_targets_source_chk check (targets_source in ('ai','manual'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.profiles add constraint profiles_cycle_chk
    check (period_length_days between 1 and 15 and cycle_length_days between 15 and 60);
exception when duplicate_object then null; end $$;

-- =====================================================================
-- 2) HABITS — color/icon/countable goals + per-day notes (journal)
-- =====================================================================
alter table public.habits
  add column if not exists color        text    not null default '#F5C518',
  add column if not exists icon         text    not null default 'checkmark',
  add column if not exists goal_type    text    not null default 'check',   -- 'check' | 'count'
  add column if not exists target_count numeric,                            -- e.g. 10000 (steps), 8 (glasses)
  add column if not exists unit         text,                               -- 'steps', 'glasses'
  add column if not exists sort_order   int     not null default 0;

do $$ begin
  alter table public.habits add constraint habits_goal_type_chk check (goal_type in ('check','count'));
exception when duplicate_object then null; end $$;

alter table public.habit_logs
  add column if not exists count numeric,
  add column if not exists note  text;

alter table public.habits_to_stop
  add column if not exists color text not null default '#F2665E',
  add column if not exists icon  text not null default 'ban';

-- =====================================================================
-- 3) HABIT STREAKS — a VIEW, not a table (always correct, even after backdating)
--    "today" honours each user's timezone + day_start_hour.
--    A streak stays alive if the last completion is today OR yesterday.
-- =====================================================================
create or replace view public.habit_streaks
with (security_invoker = true) as
with prof as (
  select p.user_id,
         ((now() at time zone coalesce(p.timezone,'UTC'))
            - make_interval(hours => coalesce(p.day_start_hour,0)))::date as today
  from public.profiles p
),
done as (
  select hl.user_id, hl.habit_id, hl.log_date
  from public.habit_logs hl
  join public.habits h on h.id = hl.habit_id
  where hl.completed
     or (h.goal_type = 'count' and h.target_count is not null and hl.count >= h.target_count)
),
islands as (
  select user_id, habit_id, log_date,
         log_date - (row_number() over (partition by habit_id order by log_date))::int as grp
  from done
),
runs as (
  select user_id, habit_id, min(log_date) as start_date, max(log_date) as end_date, count(*)::int as len
  from islands
  group by user_id, habit_id, grp
)
select
  h.id      as habit_id,
  h.user_id,
  h.habit_name,
  coalesce((select r.len from runs r join prof pr on pr.user_id = r.user_id
            where r.habit_id = h.id and r.end_date >= pr.today - 1
            order by r.end_date desc limit 1), 0)                     as current_streak,
  coalesce((select max(r.len) from runs r where r.habit_id = h.id), 0) as best_streak,
  (select max(r.end_date) from runs r where r.habit_id = h.id)         as last_completed,
  (select count(*) from done d where d.habit_id = h.id)::int           as total_completed,
  greatest(1, (select pr.today from prof pr where pr.user_id = h.user_id)
              - (h.created_at at time zone 'UTC')::date + 1)           as days_tracked
from public.habits h;

-- =====================================================================
-- 4) BODY LOGS — daily weight + optional measurements (cm)
-- =====================================================================
create table if not exists public.body_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date    date not null default current_date,
  weight_kg   numeric(5,2) check (weight_kg is null or weight_kg between 25 and 400),
  l_arm_cm    numeric(5,1),
  r_arm_cm    numeric(5,1),
  chest_cm    numeric(5,1),
  waist_cm    numeric(5,1),
  l_thigh_cm  numeric(5,1),
  r_thigh_cm  numeric(5,1),
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, log_date)
);
drop trigger if exists body_logs_updated_at on public.body_logs;
create trigger body_logs_updated_at before update on public.body_logs
  for each row execute function public.set_updated_at();

-- =====================================================================
-- 5) PERIOD TRACKING — one row per period + optional per-day detail.
--    Predictions (next period, ovulation, fertile window) are computed
--    in the app from these rows + profiles.cycle_length_days / period_length_days.
-- =====================================================================
create table if not exists public.period_cycles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  start_date  date not null,
  end_date    date,                                  -- null = ongoing / not yet confirmed
  created_at  timestamptz not null default now(),
  unique (user_id, start_date),
  check (end_date is null or end_date >= start_date)
);

create table if not exists public.period_day_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date    date not null,
  flow        text check (flow is null or flow in ('spotting','light','medium','heavy')),
  symptoms    text[] not null default '{}',          -- cramps, headache, bloating, acne, fatigue, tender_breasts, back_pain, cravings, nausea
  mood        text check (mood is null or mood in ('great','good','ok','low','irritable','anxious')),
  note        text,
  created_at  timestamptz not null default now(),
  unique (user_id, log_date)
);

-- =====================================================================
-- 6) COACH PLANS — history of AI goal-setting sessions
-- =====================================================================
create table if not exists public.coach_plans (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status            text not null default 'draft' check (status in ('draft','accepted','discarded')),
  start_weight_kg   numeric(5,2),
  target_weight_kg  numeric(5,2),
  target_date       date,
  activity_level    text check (activity_level is null or activity_level in ('low','medium','high')),
  bmi               numeric(5,2),
  bmr               int,          -- Mifflin-St Jeor, computed by app
  tdee              int,          -- bmr x activity factor, computed by app
  calories_target   int,
  protein_target    int,
  carbs_target      int,
  fat_target        int,
  weekly_change_kg  numeric(4,2),
  summary           text,         -- plan in plain words
  transcript        jsonb not null default '[]'::jsonb,
  created_at        timestamptz not null default now(),
  accepted_at       timestamptz
);

-- =====================================================================
-- 7) RLS for every new table:  auth.uid() = user_id
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['body_logs','period_cycles','period_day_logs','coach_plans'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- indexes
create index if not exists body_logs_user_date       on public.body_logs (user_id, log_date desc);
create index if not exists period_cycles_user_start  on public.period_cycles (user_id, start_date desc);
create index if not exists period_day_logs_user_date on public.period_day_logs (user_id, log_date desc);
create index if not exists coach_plans_user_created  on public.coach_plans (user_id, created_at desc);
create index if not exists habit_logs_habit_date     on public.habit_logs (habit_id, log_date);

-- grants (Supabase usually has these by default; harmless if repeated)
grant select on public.habit_streaks to authenticated;
grant all on public.body_logs, public.period_cycles, public.period_day_logs, public.coach_plans to authenticated;
