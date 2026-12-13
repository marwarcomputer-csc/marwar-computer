-- Marwar CSC Portal: secure admin-only wallet activation
-- Run once in Supabase Dashboard > SQL Editor.
-- Only users listed in public.admin_users can change wallet status.

create or replace function public.portal_admin_set_wallet_status(
  p_user_id uuid,
  p_status text
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'लॉगिन आवश्यक है।';
  end if;

  if not exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  ) then
    raise exception 'केवल अधिकृत एडमिन यह कार्य कर सकता है।';
  end if;

  if p_status not in ('active', 'frozen', 'pending') then
    raise exception 'अमान्य वॉलेट स्थिति।';
  end if;

  update public.portal_wallet_accounts
     set status = p_status
   where user_id = p_user_id;

  if not found then
    raise exception 'इस ग्राहक का वॉलेट नहीं मिला।';
  end if;

  return true;
end;
$$;

revoke all on function public.portal_admin_set_wallet_status(uuid, text) from public;
grant execute on function public.portal_admin_set_wallet_status(uuid, text) to authenticated;
