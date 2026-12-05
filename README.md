# University Ride Sharing (URS)

Petrol-cost sharing for verified university students and staff. Pilot: **BUITEMS
City and Takatu campuses, Quetta**. Ride providers offer seats on trips they are
already making; passengers contribute a fair share of the petrol cost, computed
transparently by the server:

```
Fuel cost  = Distance ÷ Mileage × Petrol price
Per seat   = Fuel cost ÷ (offered seats + driver)
Commission = Per seat × 10%      (configurable)
```
Example: 20 km on a 40 km/L bike at Rs 280/L, driver + 1 passenger →
fuel Rs 140, passenger contributes **Rs 70**, URS commission **Rs 7**, rider receives **Rs 63**.

## Features
* **One account, multiple roles** — passenger, ride provider, campus admin, super admin.
* **Identity verification** — CNIC + CMS/employee ID with keyed-HMAC duplicate
  detection, AES-256-GCM encryption at rest, masked display, private document storage,
  admin review queue with duplicate flags.
* **Vehicles** — unique plates, documents, one-time registration fee (bike Rs 300;
  car configurable) with fee snapshots, admin approval.
* **Rides** — publish with stops, route-aware search (exact / intermediate stop
  matches), atomic booking with no overbooking or duplicates, partial-segment
  contributions, start/end OTPs, live GPS tracking, in-ride chat, no-show handling.
* **Money** — immutable double-entry ledger, wallets, cash commission liabilities
  and digital deduction, reminders → grace period → suspension → automatic
  reactivation, disputes (never suspends on disputed amounts), payouts, refunds.
* **Payments** — provider abstraction with a clearly-labelled sandbox, JazzCash
  adapter and Easypaisa interface; signed, idempotent webhooks. Payments are never simulated as real.
* **Safety** — SOS with emergency contacts, ratings, complaints, blocking, GPS retention limits.
* **Admin control center** — 21 sections incl. verification, vehicles, payments,
  dues, wallets, reports/CSV, broadcasts, settings, campuses, routes, roles, audit log.
* **Recurring commutes** — matching rides suggested and notified, never auto-booked.

Dashboards: `/admin` (21 sections), `/rider` (18), `/passenger` (15). Mobile-first UI
with bottom navigation on phones.

* **Ride now (on-demand)** — a passenger requests an immediate ride; online riders
  within the configured radius see it live; the first to accept gets it (atomic, no
  double assignment). Same petrol cost-sharing, never above the quoted amount.

## Apps for every device
| Platform | How |
|---|---|
| PC (Windows/macOS/Linux) | Installable **PWA** — open the site in Chrome/Edge → *Install URS* |
| Android / iPhone (browser) | Same PWA — *Install* (Android) or *Share → Add to Home Screen* (iPhone) |
| Android / iOS native | **Expo app** in [`mobile/`](mobile/README.md) — maps, GPS, realtime, built with EAS |

## Quick start
```bash
pnpm install
cp .env.example .env.local        # fill in Supabase + identity keys (see comments)
supabase link --project-ref <ref> && supabase db push
pnpm dev
```
Then register an account and promote it to super admin (see `docs/DEPLOYMENT.md`).

## Scripts
| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (vitest): fuel engine, masking, upload safety, crypto, webhook signatures |
| `pnpm db:test` | SQL end-to-end tests against a temporary local Postgres (identity, duplicates, fuel engine, booking concurrency, OTPs, commission enforcement, payments, storage policies, privilege boundaries) |
| `pnpm db:push` | Apply migrations to the linked Supabase project |
| `pnpm db:types` | Generate TypeScript types from the linked project |

## Credentials needed for full functionality
| Integration | Status without credentials |
|---|---|
| Supabase (`NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`) | **Required** |
| Identity keys (`IDENTITY_HMAC_KEY`, `IDENTITY_ENCRYPTION_KEY`) | **Required** |
| `CRON_SECRET` | Required in production for reminders/suspensions/expiry |
| `PAYMENT_SANDBOX_SECRET` | Test payments unavailable (cash and receipts still work) |
| JazzCash (`JAZZCASH_*`) | Live mode unavailable; keep `payments.mode = sandbox` |
| Easypaisa | Interface only — implement from the merchant guide |
| `MAPBOX_ACCESS_TOKEN` | Distances estimated and labelled; map pins/presets still work |
| SMS (`SMS_*`) | SOS alerts reach admins in-app; users are told contacts were not texted |
| `FCM_SERVICE_ACCOUNT_JSON` | In-app realtime notifications only |

## Documentation
* [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture, ER diagram, flows, phase status
* [`docs/SECURITY.md`](docs/SECURITY.md) — secrets, identity protection, RLS, storage, money safety
* [`docs/API.md`](docs/API.md) — RPC catalogue, webhooks, cron, realtime
* [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Supabase + Vercel setup and go-live checklists

## Known limitations
* Seeded campus coordinates are approximate — confirm them in Admin → Campuses.
* The native app covers riding and driving; registration, documents, vehicle registration and wallet open the web dashboard.
* Push notifications to closed apps need FCM/APNs credentials (in-app realtime alerts work without them).
* Urdu is listed as a language setting, but the interface is English-only for now.
