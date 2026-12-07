-- Marwar CSC Portal: customer service requests and print orders
-- Run this AFTER portal/schema.sql in Supabase SQL Editor.

create table if not exists public.portal_service_requests (
  id uuid primary key default gen_random_uuid(),
  tracking_id text not null unique default ('CSC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  user_id uuid not null references auth.users(id) on delete cascade,
  service_name text not null check (char_length(service_name) between 2 and 120),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'received' check (status in ('received','in_progress','completed','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists portal_service_requests_user_date_idx
  on public.portal_service_requests(user_id, created_at desc);

create table if not exists public.portal_print_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('PRN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (char_length(item_type) between 2 and 120),
  quantity integer not null default 1 check (quantity between 1 and 100),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'received' check (status in ('received','in_progress','completed','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists portal_print_orders_user_date_idx
  on public.portal_print_orders(user_id, created_at desc);

alter table public.portal_service_requests enable row level security;
alter table public.portal_print_orders enable row level security;

grant select, insert, update, delete on public.portal_service_requests to authenticated;
grant select, insert, update, delete on public.portal_print_orders to authenticated;

drop policy if exists "portal service requests read own or admin" on public.portal_service_requests;
create policy "portal service requests read own or admin"
on public.portal_service_requests for select to authenticated
using (user_id = auth.uid() or public.portal_is_admin());

drop policy if exists "portal service requests insert own" on public.portal_service_requests;
create policy "portal service requests insert own"
on public.portal_service_requests for insert to authenticated
with check (user_id = auth.uid() and status = 'received');

drop policy if exists "portal service requests admin manage" on public.portal_service_requests;
create policy "portal service requests admin manage"
on public.portal_service_requests for all to authenticated
using (public.portal_is_admin())
with check (public.portal_is_admin());

drop policy if exists "portal print orders read own or admin" on public.portal_print_orders;
create policy "portal print orders read own or admin"
on public.portal_print_orders for select to authenticated
using (user_id = auth.uid() or public.portal_is_admin());

drop policy if exists "portal print orders insert own" on public.portal_print_orders;
create policy "portal print orders insert own"
on public.portal_print_orders for insert to authenticated
with check (user_id = auth.uid() and status = 'received');

drop policy if exists "portal print orders admin manage" on public.portal_print_orders;
create policy "portal print orders admin manage"
on public.portal_print_orders for all to authenticated
using (public.portal_is_admin())
with check (public.portal_is_admin());

-- Customers can create and read only their own requests/orders.
-- Only an authorized admin can update workflow status.
