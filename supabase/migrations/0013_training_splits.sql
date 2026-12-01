-- Training: link a logged set to the exercise library (optional)
alter table public.training add column if not exists exercise_id text;

-- Training splits: e.g. Push / Pull / Legs, each day with its exercises
create table if not exists public.training_splits (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null,
  days          jsonb not null default '[]'::jsonb,
  is_active     boolean not null default true,
  last_day_id   text,
  last_day_date date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists training_splits_user on public.training_splits (user_id, is_active);
alter table public.training_splits enable row level security;
create policy "own rows" on public.training_splits for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
