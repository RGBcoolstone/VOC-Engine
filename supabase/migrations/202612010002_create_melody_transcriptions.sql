create table if not exists public.melody_transcriptions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  audio_input_id uuid not null references public.audio_inputs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  engine text not null default 'spotify-basic-pitch-ts',
  model_version text not null default '1.0.1',
  status text not null default 'completed' check (status in ('completed', 'needs_review', 'failed')),
  note_events jsonb not null default '[]'::jsonb,
  note_count integer not null default 0 check (note_count >= 0),
  audio_duration_seconds numeric,
  sample_rate integer not null default 22050,
  created_at timestamptz not null default now()
);

create index if not exists melody_transcriptions_user_created_idx
  on public.melody_transcriptions(user_id, created_at desc);
create index if not exists melody_transcriptions_project_idx
  on public.melody_transcriptions(project_id, created_at desc);

alter table public.melody_transcriptions enable row level security;

drop policy if exists "Users read own melody transcriptions" on public.melody_transcriptions;
create policy "Users read own melody transcriptions"
  on public.melody_transcriptions for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users create own melody transcriptions" on public.melody_transcriptions;
create policy "Users create own melody transcriptions"
  on public.melody_transcriptions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.audio_inputs a
      where a.id = audio_input_id
        and a.project_id = project_id
        and a.user_id = (select auth.uid())
    )
  );

comment on table public.melody_transcriptions is
  'Experimental Basic Pitch note extraction results; human review is required before generation conditioning.';
