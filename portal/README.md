# Marwar CSC Portal

A separate portal foundation under `/portal/`; the existing website files remain untouched.

## Included
- Responsive Hindi-first login and registration.
- Supabase Auth email/password.
- Customer and service-partner signup request selection.
- Secure profile and wallet-ledger schema in `schema.sql`.
- Dashboard modules for service applications, print orders and account profile.

## Setup required before launch
1. In Supabase Dashboard, open **SQL Editor** and run `schema.sql`.
2. In Authentication > URL Configuration, add the deployed portal URL to the allowed redirect URLs.
3. Test email confirmation and login with a test customer and a test operator request.
4. Operator registration is only a request: actual role remains `customer` until an authorized admin changes `portal_profiles.role` to `operator` and approval_status to `active`.
5. Review all RLS policies and test with non-admin accounts.

## Wallet security
The portal wallet is a ledger, not a browser-editable balance. Browser clients can only read their own wallet and transactions. There are no client insert/update/delete policies for wallet tables. A trusted server-side function must verify payment-provider webhooks before posting credits/debits. Never put a service-role key in frontend code.

## Existing backend
The existing site uses the Supabase project already configured in `admin.html` and `customer-services.html`. This portal uses only the public publishable key. No service-role secret is included.

## Preview
After the pull request is reviewed and merged, visit `/portal/` or `/portal/index.html`.
