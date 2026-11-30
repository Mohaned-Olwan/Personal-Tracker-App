-- Keep-style notes: checklists, pin, colour, labels, archive, trash, reminder. Additive only.
alter table public.notes
  add column if not exists is_checklist boolean not null default false,
  add column if not exists checklist   jsonb   not null default '[]'::jsonb,
  add column if not exists is_pinned   boolean not null default false,
  add column if not exists is_archived boolean not null default false,
  add column if not exists color       text    not null default 'default',
  add column if not exists labels      text[]  not null default '{}',
  add column if not exists reminder_at timestamptz,
  add column if not exists deleted_at  timestamptz;
create index if not exists notes_user_state on public.notes (user_id, deleted_at, is_archived, is_pinned);
