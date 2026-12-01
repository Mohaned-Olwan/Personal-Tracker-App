-- Bank SMS → "To review" inbox (optional feature, off by default)
alter table public.profiles
  add column if not exists sms_enabled boolean not null default false,
  add column if not exists sms_senders text[] not null default '{}';

create table if not exists public.money_inbox (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source      text not null check (source in ('android','ios','paste')),
  sender      text,
  body_hash   text not null,
  preview     text,
  direction   text check (direction in ('in','out')),
  amount      numeric,
  currency    text,
  merchant    text,
  card        text,
  kind        text,
  occurred_at timestamptz not null default now(),
  parser      text,
  status      text not null default 'pending' check (status in ('pending','added','dismissed','unparsed','ignored')),
  finance_id  uuid references public.finance(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (user_id, body_hash)
);
create index if not exists money_inbox_user on public.money_inbox (user_id, status, occurred_at desc);
alter table public.money_inbox enable row level security;
create policy "own rows" on public.money_inbox for all
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Personal keys for the iPhone Shortcut (only a hash is stored)
create table if not exists public.sms_keys (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  key_hash     text not null unique,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.sms_keys enable row level security;
create policy "read own" on public.sms_keys for select using ((select auth.uid()) = user_id);
create policy "delete own" on public.sms_keys for delete using ((select auth.uid()) = user_id);

-- Message formats learned once from the AI (templates with placeholders, no personal values).
-- Server-only: RLS on with no policies, so only the edge function (service role) can use it.
create table if not exists public.sms_patterns (
  id         uuid primary key default gen_random_uuid(),
  sender_key text not null,
  template   text not null,
  regex      text,
  direction  text check (direction in ('in','out','none')),
  currency   text,
  hits       integer not null default 0,
  created_at timestamptz not null default now(),
  unique (sender_key, template)
);
alter table public.sms_patterns enable row level security;
