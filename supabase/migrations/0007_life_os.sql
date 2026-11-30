-- v3 "life OS": water, medicines, debts, task matrix, habit alarms,
-- tab toggles, intro, supplements meal slot. Additive only.

-- profiles: new settings
alter table public.profiles
  add column if not exists hidden_tabs        text[]   not null default '{}',
  add column if not exists intro_seen         boolean  not null default false,
  add column if not exists water_goal_ml      integer  not null default 2500 check (water_goal_ml between 250 and 10000),
  add column if not exists water_interval_min integer  not null default 120  check (water_interval_min between 30 and 480),
  add column if not exists notif_water        boolean  not null default true,
  add column if not exists notif_tasks        boolean  not null default true,
  add column if not exists notif_habits       boolean  not null default true,
  add column if not exists notif_meds         boolean  not null default true;

-- food: supplements slot
alter table public.calories drop constraint if exists calories_meal_type_chk;
alter table public.calories add constraint calories_meal_type_chk
  check (meal_type is null or meal_type in ('breakfast','lunch','dinner','snack_1','snack_2','snack_3','pre_workout','post_workout','supplements'));

-- tasks: Eisenhower matrix + optional deadline time
alter table public.tasks
  add column if not exists important boolean not null default false,
  add column if not exists urgent    boolean not null default false,
  add column if not exists due_time  time;
-- carry existing priority into the matrix once
update public.tasks set important = true where priority = 'high' and important = false;

-- habits: daily timed alarm
alter table public.habits
  add column if not exists reminder_time       time,
  add column if not exists reminder_offset_min integer not null default 0 check (reminder_offset_min between 0 and 240);

-- water
create table if not exists public.water_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date   date not null default current_date,
  amount_ml  integer not null check (amount_ml between -2000 and 3000),
  created_at timestamptz not null default now()
);
create index if not exists water_logs_user_date on public.water_logs (user_id, log_date desc);
alter table public.water_logs enable row level security;
create policy "own rows" on public.water_logs for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- medicines
create table if not exists public.medications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null,
  dose       text,
  times      text[] not null default '{}',     -- 'HH:MM' local times
  color      text not null default '#60A5FA',
  notes      text,
  is_active  boolean not null default true,
  start_date date not null default current_date,
  end_date   date,
  created_at timestamptz not null default now()
);
create index if not exists medications_user on public.medications (user_id);
alter table public.medications enable row level security;
create policy "own rows" on public.medications for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.med_logs (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  med_id    uuid not null references public.medications(id) on delete cascade,
  log_date  date not null,
  slot_time text not null,
  taken_at  timestamptz not null default now(),
  unique (med_id, log_date, slot_time)
);
create index if not exists med_logs_user_date on public.med_logs (user_id, log_date desc);
alter table public.med_logs enable row level security;
create policy "own rows" on public.med_logs for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (select 1 from public.medications m where m.id = med_id and m.user_id = (select auth.uid())));

-- debts
create table if not exists public.debts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  person     text not null,
  amount     numeric not null check (amount > 0),
  direction  text not null check (direction in ('i_owe','owed_to_me')),
  note       text,
  due_date   date,
  is_settled boolean not null default false,
  settled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists debts_user on public.debts (user_id, is_settled);
alter table public.debts enable row level security;
create policy "own rows" on public.debts for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
