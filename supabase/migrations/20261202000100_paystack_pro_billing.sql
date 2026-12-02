-- Paystack Pro billing foundation. Test mode is controlled by the server-side PAYSTACK_SECRET_KEY.
alter table public.profiles
  add column if not exists pro_expires_at timestamptz;

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reference text not null unique,
  provider text not null default 'paystack' check (provider = 'paystack'),
  amount_kobo integer not null check (amount_kobo = 300000),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'pending' check (status in ('pending','success','failed')),
  authorization_url text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.payment_transactions enable row level security;

drop policy if exists "Users can read their own payment transactions" on public.payment_transactions;
create policy "Users can read their own payment transactions"
  on public.payment_transactions for select
  to authenticated using (auth.uid() = user_id);

revoke insert, update, delete on public.payment_transactions from anon, authenticated;
grant select on public.payment_transactions to authenticated;

create or replace function public.activate_pro_from_payment(p_reference text, p_paid_at timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payment_transactions%rowtype;
  v_start timestamptz;
begin
  select * into v_payment
  from public.payment_transactions
  where reference = p_reference
  for update;

  if not found then return false; end if;
  if v_payment.status = 'success' then return true; end if;

  update public.payment_transactions
  set status = 'success', paid_at = p_paid_at
  where id = v_payment.id;

  insert into public.profiles (id, plan)
  values (v_payment.user_id, 'free')
  on conflict (id) do nothing;

  select greatest(coalesce(pro_expires_at, now()), now())
    into v_start
  from public.profiles
  where id = v_payment.user_id
  for update;

  update public.profiles
  set plan = 'pro', pro_expires_at = v_start + interval '30 days'
  where id = v_payment.user_id;

  return true;
end;
$$;

revoke all on function public.activate_pro_from_payment(text, timestamptz) from public, anon, authenticated;
grant execute on function public.activate_pro_from_payment(text, timestamptz) to service_role;
