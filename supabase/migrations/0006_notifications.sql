-- Applied via Supabase MCP on 2026-11-29 (migrations "notifications" + "cron_send_reminders")
-- Reminder settings, push subscriptions, sent-log, Vault secret reader, pg_cron schedule.
-- VAPID keys + cron secret were stored with vault.create_secret(...) (not committed here).
alter table public.profiles
  add column if not exists notif_prayers       boolean not null default true,
  add column if not exists notif_food          boolean not null default true,
  add column if not exists notif_weight        boolean not null default true,
  add column if not exists food_reminder_times text[]  not null default '{"10:00","15:00","21:00"}',
  add column if not exists wake_time           text    not null default '08:00',
  add column if not exists latitude            numeric,
  add column if not exists longitude           numeric;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null,
  user_agent text, created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy "own rows" on public.push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create table if not exists public.notification_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  slot text not null, title text, body text, url text,
  sent_at timestamptz not null default now(),
  unique (user_id, slot)
);
alter table public.notification_log enable row level security;
create policy "read own" on public.notification_log for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.get_app_secret(secret_name text)
returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = secret_name limit 1;
$$;
revoke all on function public.get_app_secret(text) from public, anon, authenticated;
grant execute on function public.get_app_secret(text) to service_role;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('send-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://tlymtmoujpagwymfvuiy.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 20000);
$$);
