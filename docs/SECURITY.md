# URS — Security model

## Secrets
| Secret | Where | Exposure |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | `src/lib/supabase/admin.ts` (imports `server-only`) | Server only. The build fails if a client component imports it. |
| `IDENTITY_HMAC_KEY`, `IDENTITY_ENCRYPTION_KEY` | `src/lib/security/identity.ts` (`server-only`) | Server only |
| `PAYMENT_SANDBOX_SECRET`, `JAZZCASH_*`, `CRON_SECRET`, `SMS_*`, `FCM_*`, `MAPBOX_ACCESS_TOKEN` | server modules / route handlers | Server only |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser | Public by design; RLS enforces access |

`src/lib/env.ts` validates server variables at first use. Mapbox is called
through `/api/route`, an authenticated proxy, so the token never reaches the browser.

## Identity data (CNIC, CMS ID, licence)
* **Never stored in plain text.** `identity_secrets` holds:
  * HMAC-SHA256 (keyed) of `cnic:<13 digits>`, `cms:<UNIVERSITY>:<ID>` and
    `licence:<number>`, used for duplicate detection. Domain prefixes prevent
    cross-type collisions; normalisation means formatting can't evade them.
  * AES-256-GCM ciphertext (`v1.iv.tag.ct`, random IV, authenticated).
* `identity_secrets` has **no RLS policy for users or admins**; only the service role reads it.
* Uniqueness: `profiles.verified_cms_hmac` and `verified_cnic_hmac` have unique
  indexes, so the database rejects a second verified account with the same identity.
  Unverified duplicates are flagged for admin review (`_flag_duplicates`), and
  identities belonging to suspended accounts are blocked at registration.
* Display uses `maskCnic` (`54400-*******-3`). Only a **super admin** can reveal a
  full CNIC, with a mandatory reason, and every reveal is written to `audit_logs`
  (`admin_get_cnic_ciphertext` + server-side decryption in `revealCnic`).
* Other users never see CNIC, CMS ID or licence numbers. Plates are masked
  (`QA**34`) until a booking is confirmed; phone numbers only between ride participants.

## Storage
Six **private** buckets (`profile-photos`, `vehicle-photos`, `vehicle-documents`,
`identity-documents`, `driving-licenses`, `payment-receipts`) with MIME and size limits.
* Object names must match `^<uid>/<safe-name>.(jpg|jpeg|png|webp|pdf)$` and the
  first segment must equal `auth.uid()` (no traversal, no writing into others' folders).
* Users can read only their own objects; admins only those of profiles in their campus scope.
* Identity, licence and receipt evidence **cannot be deleted or overwritten** by users.
* Files are shown via short-lived signed URLs (no public URLs).
* Server actions that register documents re-check that the path belongs to the
  caller and that the object exists.

## Database authorization
* RLS is enabled on every table. `anon` can read only active campuses.
* Column-level grants: users may update only safe profile columns (phone,
  language, avatar) and only `read_at` on notifications. Guard triggers
  (`tg_profiles_guard`, `tg_vehicles_guard`, `tg_notifications_guard`) block
  privilege escalation such as changing verification status, roles or vehicle status.
* All mutations with business meaning are security-definer RPCs with
  `search_path = public, pg_temp` and explicit `auth.uid()`/role checks.
  Internal `_*` functions are not executable by clients.
* Admin scope: `campus_admin` is restricted to assigned campuses
  (`admin_can_access_profile/campus`); `super_admin` is global. Role grants and
  CNIC reveal are super-admin only.

## Money
* Contributions are computed only in Postgres from snapshotted settings; client
  previews are informational. Route distance supplied by the client is clamped
  to `[straight-line, max_route_factor × straight-line]`.
* `transactions` (ledger) and `audit_logs` are **append-only** (`tg_immutable`);
  corrections are new reversing entries. Wallet balances are derived by trigger.
* Gateway confirmation path `_apply_payment_success` is idempotent and checks the
  amount; amount mismatches are rejected and recorded. Webhooks verify a signature
  (HMAC for sandbox, secure hash for JazzCash) with constant-time comparison and a
  freshness window for sandbox payloads.
* Sandbox payments are stored with `is_test = true`, labelled TEST everywhere,
  excluded from revenue, and **refused by the database in live mode**. No code
  path marks a payment successful without a verified gateway callback or an
  admin's verification of uploaded evidence.
* Duplicate prevention: unique indexes on normalised plates, one live booking
  request per passenger/ride, one open payment per trip, one open payout and one
  open dispute per commission; row locks on rides for seat accounting.

## Safety & privacy
* OTPs are readable only by the passenger; providers must ask for them.
  Five wrong attempts lock the code, and attempts are persisted.
* GPS points are written only by the ride's provider while the ride is in
  progress, readable only by participants and admins, and deleted after
  `location.retention_days` (default 30). No location is ever simulated:
  the tracker shows "waiting for GPS" until a real fix arrives.
* SOS reports honestly whether SMS was delivered.
* Blocking hides rides and prevents booking/messaging in both directions.

## Web hardening
`next.config.ts` sets HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict
Referrer-Policy and a Permissions-Policy limiting geolocation to self.
The middleware refreshes Supabase sessions and protects dashboard routes.
Cron is protected by a bearer secret compared in constant time.

## Operational checklist
- [ ] Generate unique `IDENTITY_*`, `CRON_SECRET`, `PAYMENT_SANDBOX_SECRET` per environment and store them in a secrets manager (back up the encryption key).
- [ ] Enable e-mail confirmation and leaked-password protection in Supabase Auth.
- [ ] Create the first super admin (see DEPLOYMENT.md) and remove any test accounts.
- [ ] Confirm campus coordinates in Admin → Campuses.
- [ ] Keep `payments.mode = sandbox` until live gateway credentials are configured and tested.
- [ ] Review `audit_logs` regularly; restrict super-admin membership.
