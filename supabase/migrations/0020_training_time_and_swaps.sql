-- timed exercises (cardio, planks): minutes and optional distance instead of weight × reps
alter table public.training add column if not exists duration_min numeric;
alter table public.training add column if not exists distance_km numeric;
-- per-date exercise swaps on the active split: { "YYYY-MM-DD": { "<original name>": { "id": "...", "name": "..." } } }
alter table public.training_splits add column if not exists swaps jsonb not null default '{}'::jsonb;
