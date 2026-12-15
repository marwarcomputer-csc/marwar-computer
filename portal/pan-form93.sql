-- Form 93 individual PAN application workflow for Marwar CSC Portal
-- Run this migration in Supabase SQL Editor after reviewing it.
-- Uploaded identity documents and receipts stay in a PRIVATE bucket.

create table if not exists public.portal_pan_applications (
  id uuid primary key default gen_random_uuid(),
  tracking_id text not null unique default ('PAN-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,10))),
  user_id uuid not null references auth.users(id) on delete cascade,
  applicant_name text not null,
  form_data jsonb not null default '{}'::jsonb,
  document_paths jsonb not null default '{}'::jsonb,
  status text not null default 'received'
    check (status in ('received','under_review','submitted','completed','rejected')),
  admin_note text not null default '',
  acknowledgement_no text not null default '',
  receipt_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists portal_pan_applications_user_date_idx
  on public.portal_pan_applications(user_id, created_at desc);

alter table public.portal_pan_applications enable row level security;

drop policy if exists "PAN customer read own or admin" on public.portal_pan_applications;
create policy "PAN customer read own or admin"
on public.portal_pan_applications for select to authenticated
using (user_id = auth.uid() or public.portal_is_admin());

drop policy if exists "PAN customer create own" on public.portal_pan_applications;
create policy "PAN customer create own"
on public.portal_pan_applications for insert to authenticated
with check (
  user_id = auth.uid()
  and status = 'received'
  and receipt_path is null
  and acknowledgement_no = ''
  and admin_note = ''
);

drop policy if exists "PAN admin update" on public.portal_pan_applications;
create policy "PAN admin update"
on public.portal_pan_applications for update to authenticated
using (public.portal_is_admin())
with check (public.portal_is_admin());

-- Private document storage. Never make this bucket public.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portal-pan-private',
  'portal-pan-private',
  false,
  5242880,
  array['image/jpeg','image/png','application/pdf']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','application/pdf'];

drop policy if exists "PAN customer upload own files" on storage.objects;
create policy "PAN customer upload own files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'portal-pan-private'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "PAN customer read own files or admin" on storage.objects;
create policy "PAN customer read own files or admin"
on storage.objects for select to authenticated
using (
  bucket_id = 'portal-pan-private'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.portal_is_admin()
  )
);

drop policy if exists "PAN admin update files" on storage.objects;
create policy "PAN admin update files"
on storage.objects for update to authenticated
using (bucket_id = 'portal-pan-private' and public.portal_is_admin())
with check (bucket_id = 'portal-pan-private' and public.portal_is_admin());

drop policy if exists "PAN admin delete files" on storage.objects;
create policy "PAN admin delete files"
on storage.objects for delete to authenticated
using (bucket_id = 'portal-pan-private' and public.portal_is_admin());

grant select, insert, update on public.portal_pan_applications to authenticated;

-- Allow the authorized admin to upload acknowledgement/receipt files
-- into the customer's own folder so the customer can read them privately.
drop policy if exists "PAN admin upload receipt files" on storage.objects;
create policy "PAN admin upload receipt files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'portal-pan-private'
  and public.portal_is_admin()
);
