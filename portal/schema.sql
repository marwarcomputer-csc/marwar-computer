-- Marwar CSC Portal foundation: profiles + secure wallet ledger
-- Run once in Supabase Dashboard > SQL Editor. Review existing project policies first.

create table if not exists public.portal_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  role text not null default 'customer' check (role in ('customer','operator','admin')),
  requested_role text not null default 'customer' check (requested_role in ('customer','operator')),
  approval_status text not null default 'active' check (approval_status in ('active','pending','blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.portal_wallet_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'pending' check (status in ('pending','active','frozen','closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.portal_wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  wallet_account_id uuid not null references public.portal_wallet_accounts(id) on delete restrict,
  amount numeric(14,2) not null check (amount <> 0),
  transaction_type text not null check (transaction_type in ('credit','debit','refund','adjustment')),
  reference text,
  description text not null default '',
  status text not null default 'posted' check (status in ('pending','posted','reversed')),
  created_at timestamptz not null default now()
);

create index if not exists portal_wallet_transactions_account_date_idx
  on public.portal_wallet_transactions(wallet_account_id, created_at desc);

create or replace function public.portal_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  );
$$;

revoke all on function public.portal_is_admin() from public;
grant execute on function public.portal_is_admin() to authenticated;

create or replace function public.portal_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  requested text;
begin
  requested := case
    when new.raw_user_meta_data ->> 'account_type' = 'partner' then 'operator'
    else 'customer'
  end;

  insert into public.portal_profiles(user_id, display_name, role, requested_role, approval_status)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name',''), 'customer',
          requested, case when requested = 'operator' then 'pending' else 'active' end)
  on conflict (user_id) do nothing;

  insert into public.portal_wallet_accounts(user_id, status)
  values (new.id, 'pending')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists portal_on_auth_user_created on auth.users;
create trigger portal_on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.portal_handle_new_user();

-- Backfill users who registered before this migration.
insert into public.portal_profiles(user_id, display_name)
select id, coalesce(raw_user_meta_data ->> 'full_name','')
from auth.users
on conflict (user_id) do nothing;

insert into public.portal_wallet_accounts(user_id)
select id from auth.users
on conflict (user_id) do nothing;

alter table public.portal_profiles enable row level security;
alter table public.portal_wallet_accounts enable row level security;
alter table public.portal_wallet_transactions enable row level security;

drop policy if exists "portal profile read own or admin" on public.portal_profiles;
create policy "portal profile read own or admin"
on public.portal_profiles for select to authenticated
using (user_id = auth.uid() or public.portal_is_admin());

drop policy if exists "portal admin manage profiles" on public.portal_profiles;
create policy "portal admin manage profiles"
on public.portal_profiles for all to authenticated
using (public.portal_is_admin())
with check (public.portal_is_admin());

drop policy if exists "portal wallet read own or admin" on public.portal_wallet_accounts;
create policy "portal wallet read own or admin"
on public.portal_wallet_accounts for select to authenticated
using (user_id = auth.uid() or public.portal_is_admin());

drop policy if exists "portal wallet tx read own or admin" on public.portal_wallet_transactions;
create policy "portal wallet tx read own or admin"
on public.portal_wallet_transactions for select to authenticated
using (
  public.portal_is_admin()
  or exists (
    select 1 from public.portal_wallet_accounts w
    where w.id = wallet_account_id and w.user_id = auth.uid()
  )
);

-- No client-side INSERT/UPDATE/DELETE policies on wallet tables.
-- Wallet credits/debits must be posted only by trusted server code after verified payment
-- or an authorized admin workflow. Never expose the Supabase service-role key in browser code.
