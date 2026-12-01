create table if not exists public.orchestration_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  audio_input_id uuid not null references public.audio_inputs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'planned' check (status in ('planned', 'cancelled')),
  brief jsonb not null default '{}'::jsonb,
  pipeline jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists orchestration_requests_user_created_idx
  on public.orchestration_requests(user_id, created_at desc);
create index if not exists orchestration_requests_project_idx
  on public.orchestration_requests(project_id, created_at desc);

alter table public.orchestration_requests enable row level security;

drop policy if exists "Users read own orchestration requests" on public.orchestration_requests;
create policy "Users read own orchestration requests"
  on public.orchestration_requests for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users create own orchestration requests" on public.orchestration_requests;
create policy "Users create own orchestration requests"
  on public.orchestration_requests for insert to authenticated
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

comment on table public.orchestration_requests is
  'Persists validated VOC-Engine pipeline plans; these are not generation jobs and do not call a provider.';
