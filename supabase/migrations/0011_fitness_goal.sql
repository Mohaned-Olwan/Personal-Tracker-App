-- false = no weight/training goal: the app works as a life tracker without body stats. Additive only.
alter table public.profiles
  add column if not exists fitness_goal boolean not null default true,
  add column if not exists trains_gym   boolean not null default true;
