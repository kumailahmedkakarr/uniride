-- =====================================================================
-- University Ride Sharing (URS) — core schema
-- Tables, enums, constraints and indexes. Business logic lives in
-- 20261205000002_functions.sql, security in 000003 (RLS) / 000004 (storage).
-- Money is numeric(12,2) PKR. All primary keys are UUIDs (except
-- append-only high-volume logs which use bigint identity).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Enums ----------------------------------------------------
create type public.user_category        as enum ('student', 'staff');
create type public.verification_status  as enum ('unsubmitted', 'pending', 'verified', 'rejected');
create type public.account_status       as enum ('active', 'suspended', 'deactivated');
create type public.provider_status      as enum ('inactive', 'active', 'suspended_dues', 'suspended_admin');
create type public.app_role             as enum ('passenger', 'provider', 'campus_admin', 'super_admin');
create type public.vehicle_status       as enum ('draft', 'payment_pending', 'under_review', 'approved', 'rejected', 'suspended');
create type public.ownership_status     as enum ('owned', 'authorized');
create type public.identity_doc_type    as enum ('cnic_front', 'cnic_back', 'student_card', 'staff_card', 'driving_licence', 'selfie');
create type public.vehicle_doc_type     as enum ('vehicle_photo', 'registration_book', 'authorization_letter', 'other');
create type public.doc_review_status    as enum ('pending', 'approved', 'rejected');
create type public.ride_status          as enum ('scheduled', 'in_progress', 'completed', 'cancelled');
create type public.request_status       as enum ('pending', 'accepted', 'rejected', 'cancelled_by_passenger', 'cancelled_by_provider', 'expired');
create type public.trip_status          as enum ('confirmed', 'picked_up', 'completed', 'cancelled', 'no_show');
create type public.payment_method       as enum ('cash', 'digital', 'bank_transfer');
create type public.payment_purpose      as enum ('vehicle_registration', 'ride_contribution', 'commission_settlement');
create type public.payment_status       as enum ('initiated', 'pending_verification', 'succeeded', 'failed', 'cancelled', 'refunded');
create type public.commission_collection as enum ('cash_liability', 'digital_deducted');
create type public.commission_status    as enum ('outstanding', 'settled', 'disputed', 'waived');
create type public.ledger_account       as enum ('provider_wallet', 'provider_commission_payable', 'platform_commission', 'platform_registration_fees');
create type public.dispute_status       as enum ('open', 'upheld', 'rejected');
create type public.complaint_status     as enum ('open', 'in_review', 'resolved', 'dismissed');
create type public.sos_status           as enum ('active', 'acknowledged', 'resolved');
create type public.payout_status        as enum ('requested', 'paid', 'rejected');
create type public.commute_direction    as enum ('to_campus', 'from_campus');

-- ---------- Generic helpers -----------------------------------------
create or replace function public.tg_set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Rejects any UPDATE/DELETE: used for immutable financial + audit tables.
create or replace function public.tg_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'Table % is append-only', tg_table_name using errcode = '42501';
end $$;

-- ---------- Campuses --------------------------------------------------
create table public.campuses (
  id              uuid primary key default gen_random_uuid(),
  university_name text not null,
  name            text not null,
  code            text not null unique check (code ~ '^[A-Z0-9_-]{2,20}$'),
  city            text not null,
  address         text,
  lat             double precision check (lat between -90 and 90),
  lng             double precision check (lng between -180 and 180),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger campuses_updated before update on public.campuses
  for each row execute function public.tg_set_updated_at();

-- ---------- Profiles (1:1 with auth.users) ---------------------------
create table public.profiles (
  id                    uuid primary key references auth.users(id) on delete cascade,
  full_name             text not null check (char_length(full_name) between 3 and 120),
  email                 text not null unique,
  phone                 text not null check (phone ~ '^\+?[0-9]{10,15}$'),
  user_category         public.user_category not null,
  campus_id             uuid not null references public.campuses(id),
  university_id_number  text not null check (char_length(university_id_number) between 3 and 30),
  cms_hmac              text not null,          -- keyed HMAC of normalised CMS / employee id
  verified_cms_hmac     text unique,            -- set only when identity verified → one verified id per person
  cnic_masked           text not null,          -- e.g. 54400-*******-3
  avatar_path           text,
  verification_status   public.verification_status not null default 'unsubmitted',
  verification_notes    text,
  licence_status        public.verification_status not null default 'unsubmitted',
  account_status        public.account_status not null default 'active',
  provider_status       public.provider_status not null default 'inactive',
  suspension_reason     text,
  duplicate_flag        boolean not null default false,
  rating_avg            numeric(3,2) not null default 0,
  rating_count          integer not null default 0,
  preferred_language    text not null default 'en',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index profiles_campus_idx on public.profiles(campus_id);
create index profiles_cms_hmac_idx on public.profiles(cms_hmac);
create index profiles_verification_idx on public.profiles(verification_status);
create trigger profiles_updated before update on public.profiles
  for each row execute function public.tg_set_updated_at();

-- Sensitive identity material. No RLS policies grant access: only
-- security-definer functions and the server (service role) touch it.
create table public.identity_secrets (
  profile_id          uuid primary key references public.profiles(id) on delete cascade,
  cnic_hmac           text not null,
  verified_cnic_hmac  text unique,              -- one verified CNIC per person
  cnic_ciphertext     text not null,            -- AES-256-GCM, key held by the server only
  created_at          timestamptz not null default now()
);
create index identity_secrets_cnic_idx on public.identity_secrets(cnic_hmac);

create table public.user_roles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  role        public.app_role not null,
  campus_id   uuid references public.campuses(id),   -- scope for campus_admin
  granted_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now(),
  unique nulls not distinct (user_id, role, campus_id),
  check (role <> 'campus_admin' or campus_id is not null)
);
create index user_roles_user_idx on public.user_roles(user_id);

-- ---------- Identity documents & verification ------------------------
create table public.identity_documents (
  id                    uuid primary key default gen_random_uuid(),
  profile_id            uuid not null references public.profiles(id) on delete cascade,
  doc_type              public.identity_doc_type not null,
  bucket                text not null check (bucket in ('identity-documents', 'driving-licenses')),
  storage_path          text not null unique,
  doc_number_ciphertext text,
  doc_number_hmac       text,
  doc_number_masked     text,
  expires_on            date,
  status                public.doc_review_status not null default 'pending',
  reviewer_id           uuid references public.profiles(id),
  review_notes          text,
  reviewed_at           timestamptz,
  created_at            timestamptz not null default now()
);
create index identity_documents_profile_idx on public.identity_documents(profile_id);
-- A driving licence number may only be approved on one account.
create unique index identity_documents_verified_licence_uq
  on public.identity_documents(doc_number_hmac)
  where doc_type = 'driving_licence' and status = 'approved';

create table public.student_verifications (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles(id) on delete cascade,
  cms_id        text not null,
  department    text not null,
  program       text not null,
  semester      smallint check (semester between 1 and 12),
  status        public.verification_status not null default 'pending',
  reviewer_id   uuid references public.profiles(id),
  review_notes  text,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index student_verifications_profile_idx on public.student_verifications(profile_id);

create table public.staff_verifications (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles(id) on delete cascade,
  employee_id   text not null,
  department    text not null,
  designation   text not null,
  status        public.verification_status not null default 'pending',
  reviewer_id   uuid references public.profiles(id),
  review_notes  text,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index staff_verifications_profile_idx on public.staff_verifications(profile_id);

-- ---------- Settings -------------------------------------------------
create table public.admin_settings (
  key          text primary key,
  value        jsonb not null,
  description  text,
  is_public    boolean not null default true,   -- readable by signed-in users
  updated_by   uuid references public.profiles(id),
  updated_at   timestamptz not null default now()
);

create table public.vehicle_categories (
  code                  text primary key check (code ~ '^[a-z_]{2,20}$'),
  name                  text not null,
  default_mileage_kmpl  numeric(6,2) not null check (default_mileage_kmpl > 0),
  max_passengers        smallint not null check (max_passengers between 1 and 8),
  requires_helmet       boolean not null default false,
  requires_seatbelt     boolean not null default false,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now()
);

-- Append-only fee history. Each vehicle payment snapshots the fee it paid,
-- so changing future fees never alters historical registrations.
create table public.vehicle_fee_settings (
  id              uuid primary key default gen_random_uuid(),
  category_code   text not null references public.vehicle_categories(code),
  fee_amount      numeric(12,2) not null check (fee_amount >= 0),
  effective_from  timestamptz not null default now(),
  created_by      uuid references public.profiles(id),
  created_at      timestamptz not null default now()
);
create index vehicle_fee_settings_cat_idx on public.vehicle_fee_settings(category_code, effective_from desc);
create trigger vehicle_fee_settings_immutable before update or delete on public.vehicle_fee_settings
  for each row execute function public.tg_immutable();

-- ---------- Vehicles -------------------------------------------------
create table public.vehicles (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references public.profiles(id) on delete restrict,
  category_code      text not null references public.vehicle_categories(code),
  plate_number       text not null check (char_length(plate_number) between 3 and 15),
  plate_normalized   text generated always as (upper(regexp_replace(plate_number, '[^A-Za-z0-9]', '', 'g'))) stored,
  make               text not null,
  model              text not null,
  model_year         smallint not null check (model_year between 1980 and 2100),
  color              text not null,
  passenger_capacity smallint not null check (passenger_capacity between 1 and 8),
  mileage_kmpl       numeric(6,2) check (mileage_kmpl is null or mileage_kmpl between 3 and 120),
  ownership_status   public.ownership_status not null,
  status             public.vehicle_status not null default 'draft',
  photo_path         text,
  rejection_reason   text,
  reviewed_by        uuid references public.profiles(id),
  reviewed_at        timestamptz,
  approved_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint vehicles_plate_unique unique (plate_normalized)
);
create index vehicles_owner_idx on public.vehicles(owner_id);
create index vehicles_status_idx on public.vehicles(status);
create trigger vehicles_updated before update on public.vehicles
  for each row execute function public.tg_set_updated_at();

create table public.vehicle_documents (
  id            uuid primary key default gen_random_uuid(),
  vehicle_id    uuid not null references public.vehicles(id) on delete cascade,
  doc_type      public.vehicle_doc_type not null,
  bucket        text not null check (bucket in ('vehicle-photos', 'vehicle-documents')),
  storage_path  text not null unique,
  status        public.doc_review_status not null default 'pending',
  created_at    timestamptz not null default now()
);
create index vehicle_documents_vehicle_idx on public.vehicle_documents(vehicle_id);

-- ---------- Payments (shared by all purposes) ------------------------
create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  payer_id            uuid not null references public.profiles(id),
  payee_id            uuid references public.profiles(id),     -- null => platform
  purpose             public.payment_purpose not null,
  amount              numeric(12,2) not null check (amount > 0),
  currency            text not null default 'PKR',
  method              public.payment_method not null,
  provider            text not null default 'manual',          -- sandbox | easypaisa | jazzcash | manual | cash
  status              public.payment_status not null default 'initiated',
  is_test             boolean not null default false,
  idempotency_key     text not null unique,
  provider_ref        text,
  provider_payload    jsonb,
  receipt_path        text,
  vehicle_id          uuid references public.vehicles(id),
  ride_passenger_id   uuid,                                     -- FK added after ride_passengers
  verified_by         uuid references public.profiles(id),
  verified_at         timestamptz,
  failure_reason      text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index payments_provider_ref_uq on public.payments(provider, provider_ref) where provider_ref is not null;
create index payments_payer_idx on public.payments(payer_id, created_at desc);
create index payments_payee_idx on public.payments(payee_id, created_at desc);
create index payments_status_idx on public.payments(status);
create trigger payments_updated before update on public.payments
  for each row execute function public.tg_set_updated_at();

create table public.vehicle_registration_payments (
  id              uuid primary key default gen_random_uuid(),
  vehicle_id      uuid not null references public.vehicles(id) on delete restrict,
  payer_id        uuid not null references public.profiles(id),
  category_code   text not null references public.vehicle_categories(code),
  fee_setting_id  uuid not null references public.vehicle_fee_settings(id),
  fee_amount      numeric(12,2) not null,                   -- snapshot
  payment_id      uuid not null unique references public.payments(id),
  status          public.payment_status not null default 'initiated',
  created_at      timestamptz not null default now()
);
create unique index vrp_one_success_per_vehicle on public.vehicle_registration_payments(vehicle_id) where status = 'succeeded';
create index vrp_vehicle_idx on public.vehicle_registration_payments(vehicle_id);

-- ---------- Rides ----------------------------------------------------
create table public.rides (
  id                    uuid primary key default gen_random_uuid(),
  provider_id           uuid not null references public.profiles(id),
  vehicle_id            uuid not null references public.vehicles(id),
  campus_id             uuid references public.campuses(id),
  origin_name           text not null,
  origin_lat            double precision not null check (origin_lat between -90 and 90),
  origin_lng            double precision not null check (origin_lng between -180 and 180),
  destination_name      text not null,
  destination_lat       double precision not null check (destination_lat between -90 and 90),
  destination_lng       double precision not null check (destination_lng between -180 and 180),
  pickup_point_name     text not null,
  pickup_lat            double precision,
  pickup_lng            double precision,
  departure_at          timestamptz not null,
  distance_km           numeric(8,2) not null check (distance_km > 0 and distance_km <= 500),
  distance_source       text not null default 'estimated' check (distance_source in ('estimated', 'mapbox', 'google')),
  route_geojson         jsonb,
  seats_total           smallint not null check (seats_total between 1 and 8),
  seats_available       smallint not null check (seats_available >= 0),
  -- Snapshots used for the contribution calculation (server-computed):
  fuel_price_pkr        numeric(8,2) not null,
  mileage_kmpl          numeric(6,2) not null,
  commission_rate       numeric(5,2) not null,
  total_fuel_cost       numeric(12,2) not null,
  per_seat_contribution numeric(12,2) not null,
  notes                 text check (char_length(notes) <= 500),
  helmet_available      boolean not null default false,
  status                public.ride_status not null default 'scheduled',
  cancel_reason         text,
  started_at            timestamptz,
  completed_at          timestamptz,
  cancelled_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (seats_available <= seats_total)
);
create index rides_search_idx on public.rides(status, departure_at);
create index rides_provider_idx on public.rides(provider_id, departure_at desc);
create index rides_campus_idx on public.rides(campus_id, departure_at);
create trigger rides_updated before update on public.rides
  for each row execute function public.tg_set_updated_at();

create table public.ride_stops (
  id        uuid primary key default gen_random_uuid(),
  ride_id   uuid not null references public.rides(id) on delete cascade,
  seq       smallint not null check (seq between 1 and 10),
  name      text not null,
  lat       double precision not null,
  lng       double precision not null,
  unique (ride_id, seq)
);

create table public.ride_requests (
  id                  uuid primary key default gen_random_uuid(),
  ride_id             uuid not null references public.rides(id) on delete cascade,
  passenger_id        uuid not null references public.profiles(id),
  seats               smallint not null check (seats between 1 and 8),
  pickup_name         text not null,
  pickup_lat          double precision,
  pickup_lng          double precision,
  dropoff_name        text not null,
  dropoff_lat         double precision,
  dropoff_lng         double precision,
  segment_km          numeric(8,2),
  quoted_contribution numeric(12,2) not null,
  quoted_commission   numeric(12,2) not null,
  payment_method      public.payment_method not null default 'cash' check (payment_method in ('cash', 'digital')),
  message             text check (char_length(message) <= 300),
  status              public.request_status not null default 'pending',
  response_note       text,
  responded_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
-- Never allow duplicate live bookings by the same passenger on a ride.
create unique index ride_requests_one_live_uq on public.ride_requests(ride_id, passenger_id)
  where status in ('pending', 'accepted');
create index ride_requests_passenger_idx on public.ride_requests(passenger_id, created_at desc);
create index ride_requests_ride_idx on public.ride_requests(ride_id, status);
create trigger ride_requests_updated before update on public.ride_requests
  for each row execute function public.tg_set_updated_at();

create table public.ride_passengers (
  id                    uuid primary key default gen_random_uuid(),
  ride_id               uuid not null references public.rides(id) on delete cascade,
  request_id            uuid not null unique references public.ride_requests(id),
  passenger_id          uuid not null references public.profiles(id),
  seats                 smallint not null,
  contribution_amount   numeric(12,2) not null,
  commission_rate       numeric(5,2) not null,
  payment_method        public.payment_method not null,
  status                public.trip_status not null default 'confirmed',
  picked_up_at          timestamptz,
  completed_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index ride_passengers_ride_idx on public.ride_passengers(ride_id);
create index ride_passengers_passenger_idx on public.ride_passengers(passenger_id, created_at desc);
create trigger ride_passengers_updated before update on public.ride_passengers
  for each row execute function public.tg_set_updated_at();

alter table public.payments
  add constraint payments_ride_passenger_fk foreign key (ride_passenger_id) references public.ride_passengers(id);
create unique index payments_one_success_per_trip on public.payments(ride_passenger_id)
  where purpose = 'ride_contribution' and status in ('succeeded', 'initiated', 'pending_verification');

-- Ride OTPs are readable only by the passenger (see RLS).
create table public.ride_otps (
  ride_passenger_id  uuid primary key references public.ride_passengers(id) on delete cascade,
  passenger_id       uuid not null references public.profiles(id),
  start_otp          text not null check (start_otp ~ '^[0-9]{4}$'),
  end_otp            text not null check (end_otp ~ '^[0-9]{4}$'),
  failed_attempts    smallint not null default 0,
  start_used_at      timestamptz,
  end_used_at        timestamptz
);

create table public.ride_locations (
  id           bigint generated always as identity primary key,
  ride_id      uuid not null references public.rides(id) on delete cascade,
  recorded_by  uuid not null references public.profiles(id),
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  accuracy_m   real,
  heading      real,
  speed_mps    real,
  recorded_at  timestamptz not null default now()
);
create index ride_locations_ride_idx on public.ride_locations(ride_id, recorded_at desc);

create table public.ride_messages (
  id            uuid primary key default gen_random_uuid(),
  ride_id       uuid not null references public.rides(id) on delete cascade,
  sender_id     uuid not null references public.profiles(id),
  recipient_id  uuid not null references public.profiles(id),
  body          text not null check (char_length(body) between 1 and 1000),
  created_at    timestamptz not null default now()
);
create index ride_messages_ride_idx on public.ride_messages(ride_id, created_at);

-- ---------- Commission, ledger, wallets ------------------------------
create table public.commissions (
  id                    uuid primary key default gen_random_uuid(),
  ride_passenger_id     uuid not null unique references public.ride_passengers(id),
  ride_id               uuid not null references public.rides(id),
  provider_id           uuid not null references public.profiles(id),
  payment_id            uuid not null references public.payments(id),
  gross_amount          numeric(12,2) not null,
  rate                  numeric(5,2) not null,
  commission_amount     numeric(12,2) not null check (commission_amount >= 0),
  collection            public.commission_collection not null,
  status                public.commission_status not null,
  due_at                timestamptz,
  reminded_at           timestamptz,
  settled_at            timestamptz,
  settlement_payment_id uuid references public.payments(id),
  settlement_note       text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index commissions_provider_idx on public.commissions(provider_id, status);
create index commissions_due_idx on public.commissions(status, due_at);
create trigger commissions_updated before update on public.commissions
  for each row execute function public.tg_set_updated_at();

create table public.wallets (
  profile_id  uuid primary key references public.profiles(id) on delete cascade,
  balance     numeric(12,2) not null default 0,
  updated_at  timestamptz not null default now()
);

-- Immutable double-entry style ledger. Balances are derived from it.
create table public.transactions (
  id                   uuid primary key default gen_random_uuid(),
  profile_id           uuid references public.profiles(id),
  account              public.ledger_account not null,
  amount               numeric(12,2) not null check (amount <> 0),
  entry_type           text not null,
  description          text not null,
  payment_id           uuid references public.payments(id),
  commission_id        uuid references public.commissions(id),
  ride_passenger_id    uuid references public.ride_passengers(id),
  created_by           uuid references public.profiles(id),
  created_at           timestamptz not null default now()
);
create index transactions_profile_idx on public.transactions(profile_id, created_at desc);
create index transactions_account_idx on public.transactions(account, created_at desc);
create trigger transactions_immutable before update or delete on public.transactions
  for each row execute function public.tg_immutable();

create table public.payout_requests (
  id            uuid primary key default gen_random_uuid(),
  provider_id   uuid not null references public.profiles(id),
  amount        numeric(12,2) not null check (amount > 0),
  destination   text not null check (char_length(destination) between 5 and 120),
  status        public.payout_status not null default 'requested',
  reference     text,
  processed_by  uuid references public.profiles(id),
  processed_at  timestamptz,
  created_at    timestamptz not null default now()
);
create unique index payout_one_open_uq on public.payout_requests(provider_id) where status = 'requested';

create table public.commission_disputes (
  id                uuid primary key default gen_random_uuid(),
  commission_id     uuid not null references public.commissions(id),
  provider_id       uuid not null references public.profiles(id),
  reason            text not null check (char_length(reason) between 10 and 1000),
  evidence_path     text,
  status            public.dispute_status not null default 'open',
  resolution_notes  text,
  reviewed_by       uuid references public.profiles(id),
  created_at        timestamptz not null default now(),
  resolved_at       timestamptz
);
create unique index commission_disputes_open_uq on public.commission_disputes(commission_id) where status = 'open';

-- ---------- Social, safety, misc -------------------------------------
create table public.ratings (
  id                 uuid primary key default gen_random_uuid(),
  ride_id            uuid not null references public.rides(id),
  ride_passenger_id  uuid not null references public.ride_passengers(id),
  rater_id           uuid not null references public.profiles(id),
  ratee_id           uuid not null references public.profiles(id),
  score              smallint not null check (score between 1 and 5),
  comment            text check (char_length(comment) <= 500),
  safety_compliant   boolean,           -- helmet / seat-belt compliance as observed
  created_at         timestamptz not null default now(),
  unique (ride_passenger_id, rater_id),
  check (rater_id <> ratee_id)
);
create index ratings_ratee_idx on public.ratings(ratee_id);

create table public.complaints (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid not null references public.profiles(id),
  against_user_id  uuid references public.profiles(id),
  ride_id          uuid references public.rides(id),
  category         text not null check (category in ('safety', 'harassment', 'payment', 'no_show', 'vehicle', 'conduct', 'app', 'other')),
  description      text not null check (char_length(description) between 10 and 2000),
  status           public.complaint_status not null default 'open',
  assigned_to      uuid references public.profiles(id),
  resolution       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index complaints_status_idx on public.complaints(status, created_at desc);
create trigger complaints_updated before update on public.complaints
  for each row execute function public.tg_set_updated_at();

create table public.emergency_contacts (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles(id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 80),
  phone         text not null check (phone ~ '^\+?[0-9]{10,15}$'),
  relationship  text not null check (char_length(relationship) between 2 and 40),
  created_at    timestamptz not null default now()
);
create index emergency_contacts_profile_idx on public.emergency_contacts(profile_id);

create table public.sos_alerts (
  id           uuid primary key default gen_random_uuid(),
  ride_id      uuid references public.rides(id),
  raised_by    uuid not null references public.profiles(id),
  lat          double precision,
  lng          double precision,
  message      text,
  status       public.sos_status not null default 'active',
  handled_by   uuid references public.profiles(id),
  handled_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index sos_alerts_status_idx on public.sos_alerts(status, created_at desc);

create table public.user_blocks (
  blocker_id  uuid not null references public.profiles(id) on delete cascade,
  blocked_id  uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text not null,
  data        jsonb not null default '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);

create table public.audit_logs (
  id           bigint generated always as identity primary key,
  actor_id     uuid references public.profiles(id),
  action       text not null,
  entity_type  text not null,
  entity_id    text,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs(entity_type, entity_id);
create index audit_logs_created_idx on public.audit_logs(created_at desc);
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.tg_immutable();

create table public.saved_locations (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  label       text not null check (char_length(label) between 1 and 40),
  name        text not null,
  lat         double precision not null check (lat between -90 and 90),
  lng         double precision not null check (lng between -180 and 180),
  created_at  timestamptz not null default now()
);
create index saved_locations_profile_idx on public.saved_locations(profile_id);

create table public.recurring_commutes (
  id                uuid primary key default gen_random_uuid(),
  profile_id        uuid not null references public.profiles(id) on delete cascade,
  campus_id         uuid references public.campuses(id),
  direction         public.commute_direction not null,
  days_of_week      smallint[] not null check (days_of_week <@ array[1,2,3,4,5,6,7]::smallint[] and cardinality(days_of_week) between 1 and 7),
  pickup_name       text not null,
  pickup_lat        double precision not null,
  pickup_lng        double precision not null,
  destination_name  text not null,
  destination_lat   double precision not null,
  destination_lng   double precision not null,
  preferred_time    time not null,
  flex_minutes      smallint not null default 30 check (flex_minutes between 0 and 180),
  vehicle_category  text references public.vehicle_categories(code),
  is_active         boolean not null default true,
  created_at        timestamptz not null default now()
);
create index recurring_commutes_profile_idx on public.recurring_commutes(profile_id);

-- Popular places / location presets (campus-scoped, admin managed)
create table public.places (
  id         uuid primary key default gen_random_uuid(),
  campus_id  uuid references public.campuses(id),
  name       text not null,
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  unique (campus_id, name)
);
