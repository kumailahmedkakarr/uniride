# URS — Deployment guide

## 1. Prerequisites
* Node.js 20+, pnpm (or npm), the [Supabase CLI](https://supabase.com/docs/guides/cli)
* A Supabase project (region near Pakistan, e.g. Mumbai `ap-south-1`)
* A Vercel account

## 2. Supabase
```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push          # applies supabase/migrations/* in order
```
The migrations create every table, function, RLS policy, the six **private**
storage buckets and the initial BUITEMS configuration (City and Takatu campuses,
bike/car categories, bike fee Rs 300, car fee Rs 1000, commission 10%, petrol Rs 280/L,
`payments.mode = sandbox`). All values are editable later in Admin → Settings.

In the Supabase dashboard:
1. **Authentication → URL Configuration**: Site URL = your app URL (e.g.
   `https://uniride.vercel.app`); add `https://<app>/**` to Redirect URLs.
2. **Authentication → Sign In / Providers → Email**: keep "Confirm email" on;
   turn on leaked-password protection; minimum password length 10.
3. **Authentication → Emails → Templates** — replace the body of these three
   templates with the files in `supabase/templates/` (same subjects as in
   `supabase/config.jsonc`):
   | Template | File |
   |---|---|
   | Confirm signup | `confirmation.html` |
   | Reset password | `recovery.html` |
   | Change email address | `email_change.html` |

   Why: the default links only work in the browser that asked for them, so a
   reset requested on a PC and opened on a phone fails. These templates link to
   `/auth/callback?token_hash=…`, which works on any device. (Without them the
   app still works in the same browser, and a confirmation opened elsewhere
   sends the user to sign in.)
4. **Authentication → Emails → SMTP Settings**: set a real sender (e.g. the
   university mail server, Resend, Brevo). Supabase's built-in sender is for
   testing only and allows just a few emails per hour.
5. **Project Settings → Data API / API Keys**: copy the Project URL, the
   `anon` key and the `service_role` key into the hosting environment.

### Account system (what users get)
Registration with CNIC / CMS duplicate checks → confirmation email (resend
from the sign-in page) → identity verification upload → admin approval.
Sign-in returns users to the page they asked for; "Forgot password?" sends a
reset link that opens a "Set a new password" page; Profile → Change password
requires the current password. Until the environment variables exist, every
database page shows a "Setup required" checklist instead of an error.
`tests/e2e/07-auth.cjs` checks all of this (31 checks) against a local stack.

### First super admin
After registering normally through the app, run in the SQL editor:
```sql
insert into public.user_roles (user_id, role)
select id, 'super_admin' from public.profiles where email = 'admin@your-university.edu.pk';
```
Further admins are granted from Admin → Roles & Permissions (campus admins are
scoped to their campuses).

## 3. Environment variables
Copy `.env.example` and fill in the values (see comments there). Generate secrets with:
```bash
openssl rand -hex 32      # IDENTITY_HMAC_KEY, CRON_SECRET, PAYMENT_SANDBOX_SECRET
openssl rand -base64 32   # IDENTITY_ENCRYPTION_KEY
```
Store `IDENTITY_ENCRYPTION_KEY` and `IDENTITY_HMAC_KEY` in a password manager or
secrets vault as well — losing them makes stored identity numbers unrecoverable and
breaks duplicate detection.

## 4. Vercel
1. Import the repository; framework preset **Next.js**.
2. Add the environment variables for Production (and Preview with a separate Supabase project).
3. Deploy. `vercel.json` schedules `/api/cron/maintenance` daily (Vercel Hobby allows only daily cron jobs; on Pro switch it to hourly, `0 * * * *`); Vercel sends
   `Authorization: Bearer $CRON_SECRET` automatically when `CRON_SECRET` is set.
   (Hobby plans allow only daily cron jobs — use a Pro plan or an external scheduler
   calling the endpoint with the bearer token.)

## 5. Payments go-live checklist
1. Keep `payments.mode = sandbox` during the pilot until a gateway is contracted.
   Sandbox payments are labelled TEST and excluded from revenue.
2. JazzCash: set `JAZZCASH_*`, configure the gateway's return/IPN URL as
   `https://<app>/api/payments/webhook/jazzcash`, and verify the field list and
   hash scheme against your merchant integration guide.
3. Easypaisa: implement `src/lib/payments/easypaisa.ts` from the merchant guide.
4. Run end-to-end test transactions, then set `payments.mode = live` in Admin → Settings.
   The database then refuses sandbox payments.

## 6. Optional integrations
| Feature | Variables | Without it |
|---|---|---|
| Road distance & place search | `MAPBOX_ACCESS_TOKEN` | Distance = straight line × `fuel.road_factor`, labelled "estimated"; presets and map pin selection still work |
| Custom map tiles | `NEXT_PUBLIC_MAP_TILE_URL` | OpenStreetMap tiles (respect the OSM tile usage policy; use a commercial tile provider at scale) |
| SOS SMS | `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER` | Admin safety team alerted in-app; user is told contacts were not texted |
| Push notifications | `FCM_SERVICE_ACCOUNT_JSON` + `notifications.push_enabled` | In-app realtime notifications only |

## 7. Verification
```bash
pnpm install
pnpm typecheck && pnpm lint && pnpm test   # TypeScript, ESLint, unit tests
pnpm db:test                               # SQL end-to-end tests on a throwaway local Postgres 15+/16
pnpm build
```
`pnpm db:test` needs a local PostgreSQL server binary (`initdb`, `pg_ctl`); it creates
a temporary cluster, loads a Supabase compatibility shim, applies all migrations and
runs `supabase/tests/*.sql`.

## 8. Before the BUITEMS pilot
- [ ] Confirm campus coordinates (Admin → Campuses) — seeded values are approximate.
- [ ] Add common pickup points (Admin → Route Management).
- [ ] Review petrol price, commission, due/grace days, cancellation windows.
- [ ] Create campus admins for City and Takatu campuses.
- [ ] Publish safety guidance and the support contact.
