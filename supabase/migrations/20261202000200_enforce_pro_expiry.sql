-- Enforce expiry at the same server-side point that reserves a generation.
create or replace function public.create_generation_with_quota(
  p_generation_id uuid,
  p_project_id uuid,
  p_user_id uuid,
  p_audio_input_id uuid,
  p_provider text,
  p_model text,
  p_settings jsonb
)
returns jsonb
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

  update public.profiles
  set plan = 'free', pro_expires_at = null
  where id = p_user_id
    and plan = 'pro'
    and pro_expires_at is not null
    and pro_expires_at <= now();

  select plan into v_plan
  from public.profiles
  where id = p_user_id;

  v_limit := case v_plan when 'pro' then 50 else 5 end;
  v_day := (now() at time zone 'UTC')::date;
  v_reset_at := (v_day + 1)::timestamp at time zone 'UTC';

  select count(*)::integer into v_used
  from public.generations
  where user_id = p_user_id
    and quota_day = v_day
    and status in ('queued', 'processing', 'completed');

  if v_used >= v_limit then
    return jsonb_build_object(
      'allowed', false, 'code', 'DAILY_LIMIT_REACHED',
      'plan', v_plan, 'daily_limit', v_limit, 'used', v_used,
      'remaining', 0, 'reset_at', v_reset_at
    );
  end if;

  insert into public.generations (
    id, project_id, user_id, audio_input_id, status, provider, model, settings, quota_day
  ) values (
    p_generation_id, p_project_id, p_user_id, p_audio_input_id,
    'queued', p_provider, p_model, coalesce(p_settings, '{}'::jsonb), v_day
  );

  return jsonb_build_object(
    'allowed', true, 'generation_id', p_generation_id,
    'plan', v_plan, 'daily_limit', v_limit, 'used', v_used + 1,
    'remaining', greatest(v_limit - v_used - 1, 0), 'reset_at', v_reset_at
  );
end;
$$;
