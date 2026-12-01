-- Wallets (e.g. Spending, Savings). Each can take bank SMS from chosen senders / card endings. Additive only.
create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#FACC15',
  icon text not null default 'wallet',
  -- which bank SMS land here: [{ "sender": "NBE", "cards": ["1234"] }]  (empty cards = every card from that sender)
  sms_rules jsonb not null default '[]'::jsonb,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.wallets enable row level security;
create policy "wallets own rows" on public.wallets for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create index if not exists wallets_user_idx on public.wallets(user_id);

alter table public.finance add column if not exists wallet_id uuid references public.wallets(id) on delete set null;
alter table public.money_inbox add column if not exists wallet_id uuid references public.wallets(id) on delete set null;
create index if not exists finance_wallet_idx on public.finance(wallet_id);
