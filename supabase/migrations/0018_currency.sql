-- Default currency, and the original amount/currency/rate for entries converted from another currency. Additive only.
alter table public.profiles add column if not exists currency text not null default 'EGP';
alter table public.finance
  add column if not exists orig_amount numeric,
  add column if not exists orig_currency text,
  add column if not exists fx_rate numeric;
