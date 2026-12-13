-- Marwar CSC Portal: secure Razorpay payment ledger
-- Run once in Supabase SQL Editor after portal/schema.sql.
-- Test-mode payment flow only. Never grant wallet writes to browser clients.

create table if not exists public.portal_payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  wallet_account_id uuid not null references public.portal_wallet_accounts(id) on delete restrict,
  amount_paise integer not null check (amount_paise in (10000, 20000, 50000, 100000)),
  currency text not null default 'INR' check (currency = 'INR'),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  status text not null default 'created' check (status in ('created','paid')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists portal_payment_orders_user_date_idx
  on public.portal_payment_orders(user_id, created_at desc);

alter table public.portal_payment_orders enable row level security;

-- No browser role can read or write payment-order records.
revoke all on table public.portal_payment_orders from public, anon, authenticated;
grant all on table public.portal_payment_orders to service_role;

-- Prevent the same Razorpay payment reference from crediting the ledger twice.
create unique index if not exists portal_wallet_transactions_razorpay_reference_uidx
  on public.portal_wallet_transactions(reference)
  where reference like 'razorpay:%';

create or replace function public.portal_credit_verified_razorpay_payment(
  p_razorpay_order_id text,
  p_razorpay_payment_id text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_row public.portal_payment_orders%rowtype;
  transaction_id uuid;
begin
  if coalesce(p_razorpay_order_id, '') = '' or coalesce(p_razorpay_payment_id, '') = '' then
    raise exception 'Payment identifiers are required';
  end if;

  select * into payment_row
  from public.portal_payment_orders
  where razorpay_order_id = p_razorpay_order_id
  for update;

  if not found then
    raise exception 'Payment order not found';
  end if;

  if payment_row.status = 'paid' then
    if payment_row.razorpay_payment_id = p_razorpay_payment_id then
      select id into transaction_id
      from public.portal_wallet_transactions
      where reference = 'razorpay:' || p_razorpay_payment_id
      limit 1;
      return transaction_id;
    end if;
    raise exception 'Order already completed with a different payment';
  end if;

  if exists (
    select 1 from public.portal_wallet_transactions
    where reference = 'razorpay:' || p_razorpay_payment_id
  ) then
    raise exception 'Payment was already credited';
  end if;

  if not exists (
    select 1 from public.portal_wallet_accounts
    where id = payment_row.wallet_account_id
      and user_id = payment_row.user_id
      and status = 'active'
  ) then
    raise exception 'Wallet is not active';
  end if;

  insert into public.portal_wallet_transactions (
    wallet_account_id, amount, transaction_type, reference, description, status
  ) values (
    payment_row.wallet_account_id,
    payment_row.amount_paise::numeric / 100,
    'credit',
    'razorpay:' || p_razorpay_payment_id,
    'Razorpay wallet top-up',
    'posted'
  )
  returning id into transaction_id;

  update public.portal_payment_orders
  set status = 'paid',
      razorpay_payment_id = p_razorpay_payment_id,
      paid_at = now()
  where id = payment_row.id;

  return transaction_id;
end;
$$;

revoke all on function public.portal_credit_verified_razorpay_payment(text, text) from public, anon, authenticated;
grant execute on function public.portal_credit_verified_razorpay_payment(text, text) to service_role;
