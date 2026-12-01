alter table public.profiles
  add column if not exists plan text not null default 'free';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_plan_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_plan_check check (plan in ('free', 'pro'));
  end if;
end $$;

create or replace function public.protect_profile_plan()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if tg_op = 'INSERT' then
      new.plan := 'free';
    elsif new.plan is distinct from old.plan then
      raise exception 'Plan changes must be performed by the trusted service role.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_plan on public.profiles;
create trigger profiles_protect_plan
before insert or update of plan on public.profiles
for each row execute function public.protect_profile_plan();

alter table public.generations
  add column if not exists quota_day date,
  add column if not exists quota_refunded_at timestamptz;

create index if not exists generations_user_quota_day_idx
  on public.generations (user_id, quota_day)
  where status in ('queued', 'processing', 'completed');

create or replace function public.create_generation_with_quota(
  p_generation_id uuid,
  p_project_id uuid,
  p_user_id uuid,
  p_audio_input_id uuid,
  p_provider text,
  p_model text,
  p_settings jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan text;
  v_limit integer;
  v_used integer;
  v_day date;
  v_reset_at timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  insert into public.profiles (id, plan)
  values (p_user_id, 'free')
  on conflict (id) do nothing;
  select plan into v_plan from public.profiles where id = p_user_id;
  v_limit := case v_plan when 'pro' then 50 else 5 end;
  v_day := (now() at time zone 'UTC')::date;
  v_reset_at := (v_day + 1)::timestamp at time zone 'UTC';

  select count(*)::integer into v_used
  from public.generations
  where user_id = p_user_id and quota_day = v_day
    and status in ('queued', 'processing', 'completed');

  if v_used >= v_limit then
    return jsonb_build_object('allowed', false, 'code', 'DAILY_LIMIT_REACHED',
      'plan', v_plan, 'daily_limit', v_limit, 'used', v_used, 'remaining', 0, 'reset_at', v_reset_at);
  end if;

  insert into public.generations (id, project_id, user_id, audio_input_id, status, provider, model, settings, quota_day)
  values (p_generation_id, p_project_id, p_user_id, p_audio_input_id, 'queued', p_provider, p_model, coalesce(p_settings, '{}'::jsonb), v_day);

  return jsonb_build_object('allowed', true, 'generation_id', p_generation_id,
    'plan', v_plan, 'daily_limit', v_limit, 'used', v_used + 1,
    'remaining', greatest(v_limit - v_used - 1, 0), 'reset_at', v_reset_at);
end;
$$;

revoke all on function public.create_generation_with_quota(uuid, uuid, uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_generation_with_quota(uuid, uuid, uuid, uuid, text, text, jsonb) to service_role;

create or replace function public.refund_failed_generation_quota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'failed' and old.status in ('queued', 'processing')
     and new.quota_refunded_at is null then
    new.quota_refunded_at := now();
    new.quota_day := null;
  end if;
  return new;
end;
$$;

drop trigger if exists generations_refund_failed_quota on public.generations;
create trigger generations_refund_failed_quota
before update of status on public.generations
for each row execute function public.refund_failed_generation_quota();