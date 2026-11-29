-- Applied via Supabase MCP on 2026-11-29
-- Which kind of goal the active plan is for: fat loss, lean bulk, recomposition, or maintenance
alter table public.profiles    add column if not exists goal_type text;
alter table public.coach_plans add column if not exists goal_type text;
do $$ begin
  alter table public.profiles add constraint profiles_goal_type_chk check (goal_type is null or goal_type in ('cut','bulk','recomp','maintain'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.coach_plans add constraint coach_plans_goal_type_chk check (goal_type is null or goal_type in ('cut','bulk','recomp','maintain'));
exception when duplicate_object then null; end $$;
