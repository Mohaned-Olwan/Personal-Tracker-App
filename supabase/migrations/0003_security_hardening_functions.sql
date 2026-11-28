-- Applied via Supabase MCP on 2026-11-29
-- rls_auto_enable is an event-trigger helper; app users never need to call it via the API
revoke execute on function public.rls_auto_enable() from anon, authenticated, public;
-- pin search_path on the notes trigger function (security advisor 0011)
alter function public.update_notes_last_modified() set search_path = public, pg_temp;
