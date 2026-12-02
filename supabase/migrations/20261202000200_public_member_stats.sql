-- Public, aggregate-only creator counts for the VOC-Engine landing page.
-- No profile identifiers, emails, or other personal data are exposed.
create or replace function public.get_public_member_stats()
returns table (total_users bigint, premium_users bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    count(*)::bigint as total_users,
    count(*) filter (where plan = 'pro')::bigint as premium_users
  from public.profiles;
$$;

revoke all on function public.get_public_member_stats() from public;
grant execute on function public.get_public_member_stats() to anon, authenticated;
