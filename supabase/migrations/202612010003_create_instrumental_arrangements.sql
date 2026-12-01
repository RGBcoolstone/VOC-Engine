-- Instrumental accompaniment drafts generated from user-reviewed melody scores.
create table if not exists public.instrumental_arrangements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  transcription_id uuid not null references public.melody_transcriptions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  engine_version text not null default 'voc-arranger-0.1.0',
  status text not null default 'draft' check (status in ('draft','reviewed','failed')),
  tempo_bpm integer not null check (tempo_bpm between 50 and 200),
  key_signature text not null,
  duration_seconds numeric not null check (duration_seconds > 0 and duration_seconds <= 120),
  chord_progression jsonb not null default '[]'::jsonb,
  tracks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists instrumental_arrangements_user_created_idx
  on public.instrumental_arrangements(user_id, created_at desc);
create index if not exists instrumental_arrangements_project_idx
  on public.instrumental_arrangements(project_id, created_at desc);
alter table public.instrumental_arrangements enable row level security;
grant select, insert, update on public.instrumental_arrangements to authenticated;
drop policy if exists "Users read own instrumental arrangements" on public.instrumental_arrangements;
create policy "Users read own instrumental arrangements"
  on public.instrumental_arrangements for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Users create arrangements from reviewed melodies" on public.instrumental_arrangements;
create policy "Users create arrangements from reviewed melodies"
  on public.instrumental_arrangements for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
    and exists (select 1 from public.melody_transcriptions t where t.id = transcription_id and t.project_id = instrumental_arrangements.project_id and t.user_id = (select auth.uid()) and t.reviewed_at is not null)
  );
drop policy if exists "Users update own instrumental arrangements" on public.instrumental_arrangements;
create policy "Users update own instrumental arrangements"
  on public.instrumental_arrangements for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))
    and exists (select 1 from public.melody_transcriptions t where t.id = transcription_id and t.project_id = project_id and t.user_id = (select auth.uid()) and t.reviewed_at is not null)
  );
comment on table public.instrumental_arrangements is
  'MIDI-ready deterministic instrumental accompaniment plans built around user-reviewed melody scores; not rendered audio.';
