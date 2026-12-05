# URS — API reference

Clients call Postgres functions through Supabase (`supabase.rpc(name, args)`) with
the user's JWT. Each function performs its own authorisation; errors are raised
as readable messages. Tables are additionally readable/writable directly where
RLS permits (own profile fields, saved locations, commutes, emergency contacts,
messages, notifications `read_at`, vehicle drafts and documents).

## User functions
| Function | Purpose |
|---|---|
| `submit_identity_verification(p_department, p_program_or_designation, p_semester)` | Submit uploaded identity documents for review |
| `estimate_contribution(p_vehicle_id, p_seats, olat, olng, dlat, dlng, p_distance_km)` | Server-computed preview for “Offer a ride” |
| `create_vehicle_registration_payment(p_vehicle_id, p_method, p_provider, p_receipt_path)` | Snapshot the fee and open a payment |
| `resubmit_vehicle(p_vehicle_id)` | Resubmit a rejected vehicle |
| `publish_ride(...)` | Publish a ride (distance bounded, contribution computed server-side) |
| `update_ride(p_ride_id, p_departure_at, p_pickup_name, p_notes, p_seats)` / `cancel_ride(p_ride_id, p_reason)` | Manage own ride |
| `search_rides(p_pickup_lat, p_pickup_lng, p_dest_lat, p_dest_lng, p_date, p_time_from, p_time_to, p_category, p_min_seats, p_max_contribution, p_campus_id, p_radius_km, p_limit)` | Route-aware search (`exact`, `intermediate`, `any`) |
| `get_ride_detail(p_ride_id)` | Safe ride view, own request/trip and OTPs |
| `quote_booking(p_ride_id, p_seats, pickup/dropoff coords)` | Exact contribution and commission disclosure |
| `request_booking(...)` / `cancel_booking(p_request_id, p_reason)` | Passenger booking |
| `get_ride_requests_for_provider(p_ride_id)` / `respond_booking(p_request_id, p_accept, p_note)` | Provider request handling (atomic, no overbooking) |
| `start_ride`, `verify_pickup(p_trip_id, p_otp)`, `complete_trip(p_trip_id, p_otp, p_cash_collected)`, `mark_no_show`, `mark_trip_paid_cash`, `complete_ride` | Trip lifecycle (OTP functions return `false` on a wrong code) |
| `initiate_ride_payment(p_trip_id, p_provider)` | Open a digital contribution payment |
| `initiate_commission_settlement(p_commission_ids, p_provider)` / `settle_commissions_from_wallet(p_commission_ids)` | Pay commission dues |
| `open_commission_dispute(p_commission_id, p_reason, p_evidence_path)` | Dispute (excluded from suspension while open) |
| `request_payout(p_amount, p_destination)` | Wallet payout request |
| `submit_rating(p_trip_id, p_score, p_comment, p_safety_compliant)` | Rate the other party after a trip |
| `raise_sos(p_ride_id, p_lat, p_lng, p_message)` | SOS (use the `raiseSos` server action to also SMS contacts) |
| `get_my_bookings()`, `provider_dashboard_stats()`, `popular_destinations(p_campus_id, p_limit)`, `commute_suggestions(p_days_ahead)` | Read models |

## On-demand functions
| Function | Purpose |
|---|---|
| `quote_instant_ride(p_seats, p_category, olat, olng, dlat, dlng, p_distance_km)` | Quote + number of riders online nearby |
| `request_instant_ride(...)` / `cancel_instant_request(p_request_id)` | Passenger request (one searching request at a time) |
| `set_driver_online(p_vehicle_id, p_lat, p_lng)`, `update_driver_location(p_lat, p_lng)`, `set_driver_offline()` | Provider availability |
| `get_nearby_instant_requests()` | Requests within the radius matching the provider's vehicle |
| `accept_instant_request(p_request_id)` | Atomic first-accept; returns the new ride id |
| `cancel_instant_trip(p_ride_id, p_reason)` | Either party, before pickup |
| `admin_instant_stats(p_campus_id)` | Riders online, searching, matched/unmatched |

## Admin functions (campus-scoped unless noted)
`admin_review_identity`, `admin_review_licence`, `admin_set_account_status`,
`admin_set_provider_status`, `admin_grant_role`/`admin_revoke_role` (super admin),
`admin_update_setting` (validated per key, audited), `admin_set_vehicle_fee`,
`admin_review_vehicle`, `admin_set_vehicle_suspended`, `admin_verify_payment`,
`admin_record_commission_settlement`, `admin_refund_payment`, `admin_resolve_dispute`,
`admin_process_payout`, `admin_update_sos`, `admin_update_complaint`, `admin_cancel_ride`,
`admin_broadcast`, `admin_overview_stats`, `admin_timeseries`, `admin_campus_breakdown`,
`admin_identity_duplicates`, `admin_get_cnic_ciphertext` (super admin, audited),
`enforce_commission_rules`, `run_maintenance`.

## HTTP endpoints
| Endpoint | Auth | Description |
|---|---|---|
| `POST /api/payments/webhook/{sandbox\|jazzcash\|easypaisa}` | Gateway signature | Verifies the signature, then calls `confirm_gateway_payment` / `fail_gateway_payment` with the service role. Idempotent; returns 400 on bad signature. |
| `GET /api/cron/maintenance` | `Authorization: Bearer $CRON_SECRET` | Runs `run_maintenance()` (request expiry, commission reminders and suspension, GPS retention, commute notifications). Scheduled daily (03:00 UTC) in `vercel.json` — the Vercel Hobby limit; on Pro, change it to hourly (`0 * * * *`) for timelier reminders. |
| `POST /api/route` | Signed-in user | `{ points: [{lat,lng}, …] }` → `{ distanceKm, durationMin, source, geometry }` via Mapbox, or `distanceKm: null, source: "estimated"`. |
| `GET /api/route?q=` | Signed-in user | Place search (Mapbox geocoding when configured). |
| `GET /admin/reports/export?days=` | Admin | CSV export (campus-scoped). |

## Server actions (secrets required)
`registerAction`, `registerIdentityDocument`, `registerLicence`, `revealCnic`,
`startVehiclePayment`, `startRidePayment`, `startCommissionPayment`,
`completeSandboxPayment` (test checkout only), `raiseSos`.

## Realtime channels
`notifications`, `ride_requests`, `ride_passengers`, `ride_locations`,
`ride_messages`, `sos_alerts`, `rides`. All subject to RLS.
