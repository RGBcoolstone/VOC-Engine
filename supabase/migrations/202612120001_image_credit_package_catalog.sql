create table if not exists public.image_credit_packages (
 id text primary key,
 name text not null,
 credits integer not null check (credits > 0),
 price_kobo integer check (price_kobo is null or price_kobo > 0),
 active boolean not null default false,
 created_at timestamptz not null default now()
);
insert into public.image_credit_packages(id,name,credits,price_kobo,active) values
 ('starter','Starter',10,null,false),('creator','Creator',30,null,false),('studio','Studio',100,null,false)
on conflict (id) do nothing;
alter table public.image_credit_packages enable row level security;
drop policy if exists "Anyone can read active image packages" on public.image_credit_packages;
create policy "Anyone can read active image packages" on public.image_credit_packages for select to authenticated using (active = true);
grant select on public.image_credit_packages to authenticated;