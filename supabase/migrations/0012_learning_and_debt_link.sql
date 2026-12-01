-- Debts: remember the money entry created when a debt was settled into the balance (so undo can remove it)
alter table public.debts add column if not exists finance_id uuid references public.finance(id) on delete set null;

-- Learning: the user's roadmaps (from the catalog, custom, or built by Kai)
create table if not exists public.learning_roadmaps (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source      text not null check (source in ('catalog','custom','kai')),
  catalog_id  text,
  title       text not null,
  description text,
  sections    jsonb,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists learning_roadmaps_user on public.learning_roadmaps (user_id, is_active);
alter table public.learning_roadmaps enable row level security;
create policy "own rows" on public.learning_roadmaps for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Learning: per-topic status
create table if not exists public.learning_progress (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  roadmap_id uuid not null references public.learning_roadmaps(id) on delete cascade,
  topic_id   text not null,
  status     text not null check (status in ('learning','done','skipped')),
  updated_at timestamptz not null default now(),
  primary key (roadmap_id, topic_id)
);
create index if not exists learning_progress_user on public.learning_progress (user_id, updated_at);
alter table public.learning_progress enable row level security;
create policy "own rows" on public.learning_progress for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
