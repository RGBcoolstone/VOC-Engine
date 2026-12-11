-- Align generation quotas with the published Free, Echo and Sonar plans.
alter table public.generations
  add column if not exists quota_month date;

update public.generations
set quota_month = date_trunc('month', created_at at time zone 'UTC')::date
where quota_month is null
  and status in ('queued', 'processing', 'completed')
  and created_at >= date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';

create index if not exists generations_user_quota_month_idx
  on public.generations (user_id, quota_month)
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
  v_month date;
  v_reset_at timestamptz;
  v_period text;
begin
  if p_user_id is null or p_generation_id is null or p_project_id is null then
    raise exception 'Generation, project, and user identifiers are required.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  insert into public.profiles (id, plan)
  values (p_user_id, 'free')
  on conflict (id) do nothing;

  select plan into v_plan from public.profiles where id = p_user_id;
  v_day := (now() at time zone 'UTC')::date;
  v_month := date_trunc('month', now() at time zone 'UTC')::date;

  if v_plan = 'echo' then
    v_limit := 15;
    v_period := 'monthly';
    v_reset_at := ((v_month + interval '1 month')::timestamp at time zone 'UTC');
    select count(*)::integer into v_used
    from public.generations
    where user_id = p_user_id and quota_month = v_month
      and status in ('queued', 'processing', 'completed');
  elsif v_plan = 'sonar' then
    v_limit := 50;
    v_period := 'monthly';
    v_reset_at := ((v_month + interval '1 month')::timestamp at time zone 'UTC');
    select count(*)::integer into v_used
    from public.generations
    where user_id = p_user_id and quota_month = v_month
      and status in ('queued', 'processing', 'completed');
  else
    v_limit := 5;
    v_period := 'daily';
    v_reset_at := ((v_day + 1)::timestamp at time zone 'UTC');
    select count(*)::integer into v_used
    from public.generations
    where user_id = p_user_id and quota_day = v_day
      and status in ('queued', 'processing', 'completed');
  end if;

  if v_used >= v_limit then
    return jsonb_build_object('allowed', false, 'code', 'GENERATION_LIMIT_REACHED',
      'plan', v_plan, 'period', v_period, 'limit', v_limit,
      'used', v_used, 'remaining', 0, 'reset_at', v_reset_at);
  end if;

  insert into public.generations
    (id, project_id, user_id, audio_input_id, status, provider, model, settings, quota_day, quota_month)
  values
    (p_generation_id, p_project_id, p_user_id, p_audio_input_id, 'queued',
     p_provider, p_model, coalesce(p_settings, '{}'::jsonb),
     case when v_period = 'daily' then v_day else null end,
     case when v_period = 'monthly' then v_month else null end);

  return jsonb_build_object('allowed', true, 'generation_id', p_generation_id,
    'plan', v_plan, 'period', v_period, 'limit', v_limit,
    'used', v_used + 1, 'remaining', greatest(v_limit - v_used - 1, 0),
    'reset_at', v_reset_at);
end;
$$;

revoke all on function public.create_generation_with_quota(uuid, uuid, uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_generation_with_quota(uuid, uuid, uuid, uuid, text, text, jsonb) to service_role;
