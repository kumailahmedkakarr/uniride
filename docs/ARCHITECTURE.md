# URS — Architecture & implementation plan

## 1. Overview

University Ride Sharing (URS) lets verified students and staff share journeys
they are already making and split the **petrol cost**. It is not a taxi service:
there is no commercial fare, no surge and no per-minute pricing.

| Layer | Technology |
|---|---|
| Web app (mobile-first) | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS v4, shadcn-style UI, Lucide icons, Recharts |
| Auth / DB / Storage / Realtime | Supabase (Postgres 15+, RLS, private buckets, realtime) |
| Maps | Leaflet + OpenStreetMap tiles; Mapbox Directions/Geocoding when a token is configured |
| Payments | Provider abstraction: Sandbox (test), JazzCash, Easypaisa (interface) |
| Notifications | In-app (realtime), SMS (pluggable), FCM push (optional) |
| Hosting | Vercel (app + cron), Supabase (managed Postgres) |

Clients: the Next.js web app is also an installable **PWA** (PC and phones, offline
fallback page, install prompt), and `mobile/` contains an **Expo / React Native**
app for Android and iOS. Every business rule lives in Postgres, so all clients call
the same RPC API with no duplicated logic.

## 2. Guiding principle: the database is the authority

* Every money amount, seat count, status change and permission check is
  computed inside **security-definer Postgres functions** that check
  `auth.uid()` and roles themselves. The browser calls them with the
  anon key + user JWT; it never computes anything that is trusted.
* Tables are protected by **RLS**; cross-user reads go through narrow read
  models (`search_rides`, `get_ride_detail`, …) that return only safe columns
  (e.g. masked plate until a booking is confirmed, no CNIC ever).
* Next.js server code uses the **service-role key only** where a secret is
  required: identity HMAC/encryption at registration, registering uploaded
  identity documents, signed payment webhooks, cron, SOS SMS.
* Internal helpers start with `_` and have EXECUTE revoked from
  `anon`/`authenticated`.

## 3. Module map

```
src/
  app/
    (auth)/login, register          sign-up with identity pre-check
    onboarding/verify               document upload & submission
    admin/…   (21 sections)         control center (campus-scoped)
    rider/…   (17 sections)         ride-provider dashboard
    passenger/… (14 sections)       passenger dashboard
    payments/sandbox/[id]           clearly-labelled TEST checkout
    api/payments/webhook/[provider] signed gateway callbacks
    api/cron/maintenance            reminders, suspensions, expiry, GPS retention
    api/route                       authenticated Mapbox proxy (token stays server-side)
  components/                        UI kit, shell, maps, ride, safety, user pages
  lib/
    supabase/{client,server,admin,middleware}.ts
    security/{identity,mask,files}.ts
    payments/{types,sandbox,jazzcash,easypaisa,webhook,index}.ts
    actions/*.ts                     server actions that need secrets
supabase/
  migrations/0001…0008               schema, functions, RLS, storage, seed
  tests/                             SQL end-to-end tests (scripts/db-test.sh)
tests/unit/                          vitest unit tests
```

## 4. Data model (ER overview)

```mermaid
erDiagram
  campuses ||--o{ profiles : "home campus"
  profiles ||--|| identity_secrets : "HMACs + encrypted numbers"
  profiles ||--o{ user_roles : has
  profiles ||--o{ identity_documents : uploads
  profiles ||--o| student_verifications : ""
  profiles ||--o| staff_verifications : ""
  profiles ||--|| wallets : owns
  profiles ||--o{ vehicles : owns
  vehicle_categories ||--o{ vehicles : ""
  vehicle_categories ||--o{ vehicle_fee_settings : "fee history"
  vehicles ||--o{ vehicle_documents : ""
  vehicles ||--o{ vehicle_registration_payments : ""
  payments ||--o| vehicle_registration_payments : ""
  vehicles ||--o{ rides : ""
  profiles ||--o{ rides : provides
  rides ||--o{ ride_stops : ""
  rides ||--o{ ride_requests : ""
  profiles ||--o{ ride_requests : requests
  ride_requests ||--o| ride_passengers : "accepted → trip"
  ride_passengers ||--|| ride_otps : "start/end OTP"
  ride_passengers ||--o{ payments : contribution
  ride_passengers ||--o| commissions : ""
  commissions ||--o{ commission_disputes : ""
  payments ||--o{ commission_settlement_items : ""
  commissions ||--o{ commission_settlement_items : ""
  profiles ||--o{ transactions : "immutable ledger"
  profiles ||--o{ payout_requests : ""
  rides ||--o{ ride_locations : "GPS (retention-limited)"
  rides ||--o{ ride_messages : ""
  ride_passengers ||--o{ ratings : ""
  profiles ||--o{ complaints : ""
  profiles ||--o{ emergency_contacts : ""
  profiles ||--o{ sos_alerts : ""
  profiles ||--o{ user_blocks : ""
  profiles ||--o{ notifications : ""
  profiles ||--o{ saved_locations : ""
  profiles ||--o{ recurring_commutes : ""
  campuses ||--o{ places : presets
  admin_settings }o--|| audit_logs : "changes audited"
```

## 5. Key flows

### Registration & identity
1. `registerAction` validates input (zod) → computes HMAC(CNIC), HMAC(university:CMS)
   → `identity_precheck` returns `ok`, `duplicate_pending`, `blocked_verified`
   or `blocked_suspended`.
2. Supabase Auth sign-up; profile + `identity_secrets` (HMACs + AES-GCM ciphertext)
   inserted with the service role. Any failure deletes the auth user (no orphans).
3. User uploads CNIC front/back + university card to the private bucket;
   a server action verifies ownership and registers them.
4. `submit_identity_verification` → admin reviews → on approval
   `verified_cms_hmac` / `verified_cnic_hmac` are set; **unique indexes** make
   a second verified identity with the same numbers impossible.

### Vehicle registration
Details (unique normalised plate) → documents → fee (snapshot of the current
`vehicle_fee_settings`, e.g. bike Rs 300) → payment (sandbox/live gateway or
receipt for admin verification) → admin review → approved. Licence must be verified.

### Ride, booking and trip
* `publish_ride` bounds the distance server-side
  (straight-line ≤ distance ≤ `fuel.max_route_factor` × straight-line), snapshots
  petrol price, mileage and commission rate, and computes
  `total = distance / mileage × price`, `per_seat = total / (seats + 1)`.
* `request_booking` re-quotes on the server; a partial unique index allows one
  live request per passenger per ride.
* `respond_booking` locks the ride row (`FOR UPDATE`) so concurrent accepts
  can never overbook; it creates the trip and 4-digit start/end OTPs that only
  the passenger can read.
* `verify_pickup` / `complete_trip` check OTPs (5 attempts, persisted).
* Cash: completion records the contribution and a **commission liability**.
  Digital: payment via gateway; commission deducted when credited to the wallet.

### On-demand ("Ride now")
`request_instant_ride` validates the passenger and stores a server quote (category
mileage, bounded distance). Online providers (`driver_availability`, location
refreshed every ~20 s, stale after `instant.location_stale_minutes`) within
`instant.search_radius_km` are notified and see it via `get_nearby_instant_requests`.
`accept_instant_request` locks the request row so exactly one provider wins, recomputes
with that vehicle's mileage (capped at the quote), creates an ordinary ride + trip + OTPs
and starts it so the passenger can track the rider to the pickup. Requests expire after
`instant.request_timeout_minutes`; either side can cancel before pickup.

### Commission enforcement
`run_maintenance` (daily cron on Vercel Hobby, hourly on Pro) sends reminders before due date, then after the
grace period suspends ride publishing (`provider_status = suspended_dues`) only
for **undisputed** overdue amounts. Settlement (wallet, gateway, or admin-recorded
offline payment) triggers `_refresh_provider_status`, which reactivates the
account automatically.

## 6. Implementation plan & status

| Phase | Scope | Status |
|---|---|---|
| 1 | Schema, RLS, storage, settings, identity crypto, auth & registration | ✅ Done, DB tests |
| 2 | Admin control center (21 sections), verification, fees, audit | ✅ Done |
| 3 | Rider: vehicles, fees, offer ride, requests, trip controls, earnings, commission, wallet | ✅ Done |
| 4 | Passenger: search/matching, booking, OTP trips, payments, commutes, safety | ✅ Done |
| 5 | Payments: provider abstraction, sandbox, JazzCash, webhooks, refunds, ledger | ✅ Sandbox + JazzCash adapter; Easypaisa interface only |
| 6 | Live GPS, messaging, SOS, ratings, complaints, blocking, notifications | ✅ Done (SMS/FCM need credentials) |
| 7 | Tests, docs, deployment | ✅ SQL e2e + unit tests, docs |
| 8 | On-demand "Ride now": driver availability, radius matching, first-accept-wins, en-route tracking | ✅ Done, DB tests |
| 9 | PWA (PC + mobile install) and Expo Android/iOS app | ✅ Done (store builds need developer accounts) |
| Later | Urdu translations, Easypaisa live integration, native push | ⏳ Planned |
