-- Transfers between your own account and card: the receiving card/account ending. Additive only.
alter table public.money_inbox add column if not exists to_card text;
