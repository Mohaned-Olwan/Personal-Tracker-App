-- Money month start day (payday cycle) and the date Insights start counting from (null = sign-up date). Additive only.
alter table public.profiles
  add column if not exists money_month_start smallint not null default 1 check (money_month_start between 1 and 28),
  add column if not exists insights_start_date date;
