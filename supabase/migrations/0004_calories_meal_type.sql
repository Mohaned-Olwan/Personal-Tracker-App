-- Applied via Supabase MCP on 2026-11-29
-- Meal slot for each food entry. Nullable so existing rows stay valid (shown as "Other").
alter table public.calories add column if not exists meal_type text;
do $$ begin
  alter table public.calories add constraint calories_meal_type_chk
    check (meal_type is null or meal_type in ('breakfast','lunch','dinner','snack_1','snack_2','snack_3','pre_workout','post_workout'));
exception when duplicate_object then null; end $$;
create index if not exists calories_user_date on public.calories (user_id, log_date);
