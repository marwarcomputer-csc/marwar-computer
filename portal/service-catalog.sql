-- Marwar CSC Portal: editable service catalog and admin-controlled rates
-- Run once in Supabase Dashboard > SQL Editor.

create table if not exists public.portal_service_catalog (
  id uuid primary key default gen_random_uuid(),
  service_name text not null unique check (char_length(service_name) between 2 and 120),
  category text not null check (char_length(category) between 2 and 120),
  price numeric(10,2) not null default 0 check (price >= 0 and price <= 100000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.portal_service_catalog(service_name,category,price) values
('New PAN Application','PAN Card Services',50),
('PAN Card Correction','PAN Card Services',50),
('PAN Status Check','PAN Card Services',20),
('Aadhaar PDF सहायता','Aadhaar & Ration Services',20),
('Ration Card PDF','Aadhaar & Ration Services',20),
('Ration to Aadhaar सहायता','Aadhaar & Ration Services',50),
('Aadhaar संबंधित सहायता','Aadhaar & Ration Services',50),
('Farmer PDF Download','Farmer & Agriculture Services',30),
('Farmer ID सहायता','Farmer & Agriculture Services',50),
('Khasra / Jamabandi PDF सहायता','Farmer & Agriculture Services',30),
('Voter PDF Download','Voter Services',20),
('Voter Mobile Link सहायता','Voter Services',40),
('DL PDF Download','Driving Licence & Vehicle',30),
('RC PDF Download','Driving Licence & Vehicle',30),
('LL Exam सहायता','Driving Licence & Vehicle',50),
('PUC Certificate Print','Driving Licence & Vehicle',20),
('Birth Certificate Print','Certificate & Government Documents',30),
('Government Document Print','Certificate & Government Documents',20),
('Electricity Bill सहायता','Certificate & Government Documents',20),
('PVC Card Print','Print, PVC & Design',50),
('Aadhaar PVC Print','Print, PVC & Design',50),
('QR Standee Design','Print, PVC & Design',100),
('Photo Editing','Print, PVC & Design',50),
('Passport Size Photo','Print, PVC & Design',30),
('PDF Print प्रति पेज','Print, PVC & Design',5),
('Document Scan प्रति पेज','Print, PVC & Design',10)
on conflict (service_name) do nothing;

alter table public.portal_service_catalog enable row level security;
grant select on public.portal_service_catalog to authenticated;
grant update on public.portal_service_catalog to authenticated;

drop policy if exists "portal catalog read active or admin" on public.portal_service_catalog;
create policy "portal catalog read active or admin"
on public.portal_service_catalog for select to authenticated
using (active = true or public.portal_is_admin());

drop policy if exists "portal catalog admin update" on public.portal_service_catalog;
create policy "portal catalog admin update"
on public.portal_service_catalog for update to authenticated
using (public.portal_is_admin())
with check (public.portal_is_admin());

-- Initial rates are suggested Marwar Computer service charges, not government fees.
-- Government/third-party fees, if any, must be disclosed separately.
