# Marwar CSC Portal — Foundation

This folder is a separate first-stage portal and does not replace the existing website files.

## Current foundation
- Responsive Hindi-first portal landing page.
- Supabase email/password authentication.
- Signup metadata distinguishes `customer` and `partner` account types.
- Session restore and logout.
- Dashboard placeholders for customer/operator workflows, wallet and print orders.

## Important implementation boundary
Wallet balances and transactions are deliberately **not** simulated in browser storage. Before enabling either customer or operator wallets, implement a server-side ledger (append-only transactions), verified payment webhooks, authorization checks, and Supabase Row Level Security. Never let a browser client write its own wallet balance.

## Existing backend
The existing site uses the Supabase project already configured in `admin.html` and `customer-services.html`. This portal currently uses the same public publishable key for authentication only. Do not place a service-role key in frontend code.

## Next build stages
1. Confirm the Supabase Auth email-confirmation and redirect settings for the new path `/portal/`.
2. Add profile and role tables with RLS policies; do not trust editable user metadata as authorization.
3. Implement customer/operator service dashboards and order tables.
4. Implement wallet ledger and payment gateway only after backend policies and provider credentials are configured.
5. Connect the print-order pipeline and PVC/Farmer ID print templates.
6. Add a link from the main website only after reviewing this branch and testing.

## Preview
After merging/deploying to GitHub Pages, open `/portal/` or `/portal/index.html`.
