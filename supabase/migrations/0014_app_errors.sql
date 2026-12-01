-- Crash reports from the app's error screen, so bugs can be fixed without screenshots
create table if not exists public.app_errors (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid default auth.uid() references auth.users(id) on delete cascade,
  message    text,
  stack      text,
  url        text,
  platform   text,
  user_agent text,
  created_at timestamptz not null default now()
);
alter table public.app_errors enable row level security;
create policy "insert own" on public.app_errors for insert with check ((select auth.uid()) = user_id);
create policy "read own" on public.app_errors for select using ((select auth.uid()) = user_id);
