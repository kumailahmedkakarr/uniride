-- =====================================================================
-- URS — 1-Hour Rider "I am going" Announcements & 1-Hour Booking Auto-Cancel
-- 1. Riders can announce a ride ("I am going") visible to all registered
--    customers for 1 hour, auto-deleted after 1 hour, and renewable anytime.
-- 2. Bookings (both pending & confirmed) remain valid for up to 1 hour,
--    after which they are automatically cancelled/expired and seats restored.
-- =====================================================================

-- ---------- 1. Ride Announcements Table ------------------------------
create table if not exists public.ride_announcements (
  id                     uuid primary key default gen_random_uuid(),
  rider_id               uuid not null references public.profiles(id) on delete cascade,
  vehicle_id             uuid not null references public.vehicles(id) on delete cascade,
  campus_id              uuid references public.campuses(id),
  origin_name            text not null check (char_length(trim(origin_name)) between 2 and 160),
  origin_lat             double precision not null check (origin_lat between -90 and 90),
  origin_lng             double precision not null check (origin_lng between -180 and 180),
  destination_name       text not null check (char_length(trim(destination_name)) between 2 and 160),
  destination_lat        double precision not null check (destination_lat between -90 and 90),
  destination_lng        double precision not null check (destination_lng between -180 and 180),
  distance_km            numeric(8,2) not null check (distance_km > 0 and distance_km <= 30),
  seats_total            smallint not null check (seats_total between 1 and 8),
  seats_available        smallint not null check (seats_available >= 0 and seats_available <= seats_total),
  per_seat_contribution  numeric(12,2) not null check (per_seat_contribution >= 0),
  message                text not null check (char_length(trim(message)) between 2 and 300),
  expires_at             timestamptz not null default (now() + interval '1 hour'),
  renewed_count          integer not null default 0,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index if not exists ride_announcements_expires_idx
  on public.ride_announcements(expires_at);
create index if not exists ride_announcements_rider_idx
  on public.ride_announcements(rider_id, expires_at desc);

drop trigger if exists ride_announcements_updated on public.ride_announcements;
create trigger ride_announcements_updated before update on public.ride_announcements
  for each row execute function public.tg_set_updated_at();

-- ---------- 2. 1-Hour Booking Expiry Columns & Settings --------------
alter table public.ride_requests
  add column if not exists expires_at timestamptz;

alter table public.ride_passengers
  add column if not exists expires_at timestamptz,
  add column if not exists cancel_reason text;

update public.admin_settings
set value = '60'
where key = 'booking.request_expiry_minutes';

update public.ride_requests
set expires_at = coalesce(expires_at, created_at + interval '1 hour')
where status in ('pending', 'accepted') and expires_at is null;

update public.ride_passengers
set expires_at = coalesce(expires_at, created_at + interval '1 hour')
where status = 'confirmed' and expires_at is null;

create or replace function public.tg_booking_default_expiry() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.expires_at is null then
    new.expires_at := now() + interval '1 hour';
  end if;
  return new;
end $$;

drop trigger if exists ride_requests_default_expiry on public.ride_requests;
create trigger ride_requests_default_expiry before insert on public.ride_requests
  for each row execute function public.tg_booking_default_expiry();

drop trigger if exists ride_passengers_default_expiry on public.ride_passengers;
create trigger ride_passengers_default_expiry before insert on public.ride_passengers
  for each row execute function public.tg_booking_default_expiry();

-- ---------- 3. Automatic Deletion & Auto-Cancellation Sweeps ---------
create or replace function public.expire_ride_announcements() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_deleted integer := 0;
begin
  delete from public.ride_announcements where expires_at <= now();
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;

create or replace function public.expire_stale_bookings() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_pending integer := 0;
  v_confirmed integer := 0;
  r record;
begin
  -- Expire unanswered pending requests older than 1 hour
  update public.ride_requests rq
  set status = 'expired',
      response_note = coalesce(rq.response_note, 'Automatically cancelled after 1 hour validity window')
  from public.rides rd
  where rd.id = rq.ride_id
    and rq.status = 'pending'
    and (rd.departure_at <= now() or coalesce(rq.expires_at, rq.created_at + interval '1 hour') <= now());
  get diagnostics v_pending = row_count;

  -- Auto-cancel confirmed bookings whose 1-hour availability window elapsed before pickup
  for r in
    select t.id as trip_id, t.request_id, t.ride_id, t.passenger_id, t.seats, rd.provider_id, rd.destination_name
    from public.ride_passengers t
    join public.rides rd on rd.id = t.ride_id
    where t.status = 'confirmed'
      and coalesce(t.expires_at, t.created_at + interval '1 hour') <= now()
      and rd.status in ('scheduled', 'in_progress')
    for update of t
  loop
    update public.ride_passengers
    set status = 'cancelled',
        cancel_reason = 'Automatically cancelled after 1 hour validity window'
    where id = r.trip_id and status = 'confirmed';

    update public.ride_requests
    set status = 'expired',
        response_note = 'Automatically cancelled after 1 hour validity window'
    where id = r.request_id and status = 'accepted';

    update public.rides
    set seats_available = least(seats_total, seats_available + r.seats)
    where id = r.ride_id and status = 'scheduled';

    perform public._notify(
      r.passenger_id,
      'booking_expired',
      'Booking auto-cancelled after 1 hour',
      'Your booking to ' || r.destination_name || ' was automatically cancelled after the 1 hour validity window.',
      jsonb_build_object('ride_id', r.ride_id, 'request_id', r.request_id)
    );
    perform public._notify(
      r.provider_id,
      'booking_expired',
      'Confirmed booking auto-cancelled (1 hr)',
      'A confirmed seat on your ride to ' || r.destination_name || ' was automatically released after 1 hour.',
      jsonb_build_object('ride_id', r.ride_id, 'request_id', r.request_id)
    );
    v_confirmed := v_confirmed + 1;
  end loop;

  return v_pending + v_confirmed;
end $$;

-- ---------- 4. Updated Booking Functions (Enforce 1-hr Validity) -----
create or replace function public.request_booking(p_ride_id uuid, p_seats integer,
  p_pickup_name text, p_dropoff_name text,
  p_pickup_lat float8 default null, p_pickup_lng float8 default null,
  p_dropoff_lat float8 default null, p_dropoff_lng float8 default null,
  p_payment_method public.payment_method default 'cash', p_message text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.profiles; rd public.rides; q jsonb; v_id uuid; v_prov public.profiles;
  v_max numeric; v_seg numeric;
begin
  perform public.expire_stale_bookings();
  p := public._assert_passenger_ok();
  select * into rd from public.rides where id = p_ride_id;
  if rd.id is null or rd.status <> 'scheduled' or rd.departure_at <= now() then raise exception 'This ride is no longer available'; end if;
  if rd.provider_id = p.id then raise exception 'You cannot book your own ride'; end if;
  select * into v_prov from public.profiles where id = rd.provider_id;
  if v_prov.account_status <> 'active' or v_prov.provider_status <> 'active' then raise exception 'This ride is no longer available'; end if;
  if public.is_blocked_between(p.id, rd.provider_id) then raise exception 'You cannot book this ride'; end if;
  if p_seats < 1 or p_seats > public.setting_num('booking.max_seats_per_request') then
    raise exception 'You can request between 1 and % seats', public.setting_num('booking.max_seats_per_request');
  end if;
  if p_seats > rd.seats_available then raise exception 'Only % seat(s) left', rd.seats_available; end if;
  if p_payment_method not in ('cash', 'digital') or not (public.setting_value('payments.methods') ? p_payment_method::text) then
    raise exception 'Payment method not available';
  end if;
  if coalesce(trim(p_pickup_name), '') = '' or coalesce(trim(p_dropoff_name), '') = '' then
    raise exception 'Pickup and drop-off are required';
  end if;

  v_max := public.active_max_ride_distance_km(rd.service_area_id);
  if rd.distance_km > v_max then
    perform public._log_distance_check('booking', rd.distance_km, v_max, false,
      public._limit_error_message('passenger', v_max), rd.origin_lat, rd.origin_lng, rd.destination_lat, rd.destination_lng, rd.service_area_id);
    raise exception '%', public._limit_error_message('passenger', v_max);
  end if;

  q := public.quote_booking(p_ride_id, p_seats, p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng);
  v_seg := (q->>'segment_km')::numeric;
  if v_seg > v_max then
    perform public._log_distance_check('booking', v_seg, v_max, false,
      public._limit_error_message('passenger', v_max), p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, rd.service_area_id);
    raise exception '%', public._limit_error_message('passenger', v_max);
  end if;

  perform public._log_distance_check('booking', v_seg, v_max, true, null,
    coalesce(p_pickup_lat, rd.origin_lat), coalesce(p_pickup_lng, rd.origin_lng),
    coalesce(p_dropoff_lat, rd.destination_lat), coalesce(p_dropoff_lng, rd.destination_lng), rd.service_area_id);

  begin
    insert into public.ride_requests(ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lng,
      dropoff_name, dropoff_lat, dropoff_lng, segment_km, quoted_contribution, quoted_commission, payment_method, message, expires_at)
    values (rd.id, p.id, p_seats, trim(p_pickup_name), p_pickup_lat, p_pickup_lng, trim(p_dropoff_name), p_dropoff_lat, p_dropoff_lng,
      v_seg, (q->>'contribution')::numeric, (q->>'commission')::numeric, p_payment_method,
      nullif(trim(p_message), ''), now() + interval '1 hour')
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already have an active booking request for this ride' using errcode = '23505';
  end;
  perform public._notify(rd.provider_id, 'booking_request', 'New booking request (1 hr validity)',
    p.full_name || ' requested ' || p_seats || ' seat(s) to ' || trim(p_dropoff_name),
    jsonb_build_object('ride_id', rd.id, 'request_id', v_id));
  return v_id;
end $$;

create or replace function public.respond_booking(p_request_id uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare rq public.ride_requests; rd public.rides; v_trip uuid; v_exp timestamptz := now() + interval '1 hour';
begin
  perform public.expire_stale_bookings();
  select * into rq from public.ride_requests where id = p_request_id;
  if rq.id is null then raise exception 'Request not found'; end if;
  select * into rd from public.rides where id = rq.ride_id for update;
  if rd.provider_id <> auth.uid() then raise exception 'Request not found'; end if;
  select * into rq from public.ride_requests where id = p_request_id for update;
  if rq.status <> 'pending' then raise exception 'This request was already %', rq.status; end if;

  if not p_accept then
    update public.ride_requests set status = 'rejected', response_note = nullif(trim(p_note), ''), responded_at = now() where id = rq.id;
    perform public._notify(rq.passenger_id, 'booking_rejected', 'Booking not accepted',
      'Your request for the ride to ' || rd.destination_name || ' was declined.', jsonb_build_object('ride_id', rd.id));
    return;
  end if;

  if rd.status <> 'scheduled' or rd.departure_at <= now() then raise exception 'Ride is no longer open'; end if;
  if rd.seats_available < rq.seats then raise exception 'Not enough seats left (% available)', rd.seats_available; end if;
  if (select account_status from public.profiles where id = rq.passenger_id) <> 'active' then
    raise exception 'Passenger account is not active';
  end if;

  update public.rides set seats_available = seats_available - rq.seats where id = rd.id;
  update public.ride_requests set status = 'accepted', response_note = nullif(trim(p_note), ''), responded_at = now(), expires_at = v_exp where id = rq.id;
  insert into public.ride_passengers(ride_id, request_id, passenger_id, seats, contribution_amount, commission_rate, payment_method, expires_at)
  values (rd.id, rq.id, rq.passenger_id, rq.seats, rq.quoted_contribution, rd.commission_rate, rq.payment_method, v_exp)
  returning id into v_trip;
  insert into public.ride_otps(ride_passenger_id, passenger_id, start_otp, end_otp)
  values (v_trip, rq.passenger_id, public._random_otp(), public._random_otp());

  update public.ride_requests set status = 'rejected', response_note = 'Ride is full', responded_at = now()
    where ride_id = rd.id and status = 'pending' and seats > rd.seats_available - rq.seats;

  perform public._notify(rq.passenger_id, 'booking_accepted', 'Booking confirmed (valid 1 hour)',
    'Your seat to ' || rd.destination_name || ' is confirmed and valid for 1 hour. Pickup: ' || rd.pickup_point_name,
    jsonb_build_object('ride_id', rd.id, 'trip_id', v_trip, 'expires_at', v_exp));
end $$;

-- ---------- 5. Rider Announcement RPCs (1-Hour Auto-Delete & Renew) ---
create or replace function public.announce_ride(
  p_vehicle_id uuid,
  p_origin_name text, p_origin_lat float8, p_origin_lng float8,
  p_destination_name text, p_destination_lat float8, p_destination_lng float8,
  p_seats integer default 1,
  p_distance_km numeric default null,
  p_message text default null,
  p_campus_id uuid default null
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.vehicles;
  v_cat public.vehicle_categories;
  v_area_id uuid;
  v_max numeric;
  v_straight numeric;
  v_dist numeric;
  v_mileage numeric;
  v_price numeric := public.setting_num('fuel.petrol_price_pkr');
  v_rate numeric := public.setting_num('commission.rate_percent');
  r record;
  v_id uuid;
  v_msg text;
begin
  perform public.expire_ride_announcements();
  v := public._assert_can_publish(p_vehicle_id);
  select * into v_cat from public.vehicle_categories where code = v.category_code;

  if coalesce(trim(p_origin_name), '') = '' or coalesce(trim(p_destination_name), '') = '' then
    raise exception 'Origin and destination are required';
  end if;
  if p_seats < 1 or p_seats > least(v.passenger_capacity, v_cat.max_passengers) then
    raise exception 'Seats must be between 1 and %', least(v.passenger_capacity, v_cat.max_passengers);
  end if;

  v_area_id := coalesce(public.resolve_service_area(p_origin_lat, p_origin_lng), public.resolve_service_area(p_destination_lat, p_destination_lng));
  if v_area_id is null then
    raise exception 'Announcements are only supported within Quetta, Balochistan.';
  end if;
  v_max := public.active_max_ride_distance_km(v_area_id);

  v_straight := public.haversine_km(p_origin_lat, p_origin_lng, p_destination_lat, p_destination_lng)::numeric;
  if v_straight < 0.3 then raise exception 'Origin and destination are too close together'; end if;
  v_dist := case
    when p_distance_km is null then round(v_straight * public.setting_num('fuel.road_factor'), 2)
    else round(greatest(v_straight, least(p_distance_km, v_straight * public.setting_num('fuel.max_route_factor'))), 2)
  end;
  if v_dist > v_max then
    raise exception '%', public._limit_error_message('provider', v_max);
  end if;

  v_mileage := coalesce(v.mileage_kmpl, v_cat.default_mileage_kmpl);
  select * into r from public.fuel_contribution(v_dist, v_mileage, v_price, p_seats, v_rate);

  v_msg := coalesce(nullif(trim(p_message), ''),
    'I am going from ' || trim(p_origin_name) || ' to ' || trim(p_destination_name) || '. Any passenger available?');

  insert into public.ride_announcements(
    rider_id, vehicle_id, campus_id, origin_name, origin_lat, origin_lng,
    destination_name, destination_lat, destination_lng, distance_km,
    seats_total, seats_available, per_seat_contribution, message, expires_at
  ) values (
    auth.uid(), v.id, coalesce(p_campus_id, (select campus_id from public.profiles where id = auth.uid())),
    trim(p_origin_name), p_origin_lat, p_origin_lng,
    trim(p_destination_name), p_destination_lat, p_destination_lng, v_dist,
    p_seats, p_seats, r.per_seat_contribution, left(v_msg, 300), now() + interval '1 hour'
  )
  returning id into v_id;

  perform public._audit('ride_announced', 'ride_announcement', v_id::text,
    jsonb_build_object('distance_km', v_dist, 'per_seat', r.per_seat_contribution));
  return v_id;
end $$;

create or replace function public.renew_ride_announcement(p_announcement_id uuid)
returns timestamptz language plpgsql security definer set search_path = public, pg_temp as $$
declare v_exp timestamptz := now() + interval '1 hour';
begin
  perform public.expire_ride_announcements();
  update public.ride_announcements
  set expires_at = v_exp,
      renewed_count = renewed_count + 1
  where id = p_announcement_id and rider_id = auth.uid();
  if not found then
    raise exception 'This announcement already expired after 1 hour and was deleted. Post it again to share for another hour.';
  end if;
  return v_exp;
end $$;

create or replace function public.delete_ride_announcement(p_announcement_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.ride_announcements where id = p_announcement_id and rider_id = auth.uid();
end $$;

create or replace function public.get_active_ride_announcements()
returns table(
  id uuid, rider_id uuid, rider_name text, rider_rating numeric, rider_rating_count integer,
  vehicle_category text, vehicle_make text, vehicle_model text, vehicle_color text, plate_masked text,
  origin_name text, origin_lat float8, origin_lng float8,
  destination_name text, destination_lat float8, destination_lng float8,
  distance_km numeric, seats_total smallint, seats_available smallint,
  per_seat_contribution numeric, message text, expires_at timestamptz, renewed_count integer, created_at timestamptz
) language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  perform public.expire_ride_announcements();
  return query
  select a.id, a.rider_id, p.full_name, p.rating_avg, p.rating_count,
    v.category_code, v.make, v.model, v.color, public.mask_plate(v.plate_normalized),
    a.origin_name, a.origin_lat, a.origin_lng,
    a.destination_name, a.destination_lat, a.destination_lng,
    a.distance_km, a.seats_total, a.seats_available,
    a.per_seat_contribution, a.message, a.expires_at, a.renewed_count, a.created_at
  from public.ride_announcements a
  join public.profiles p on p.id = a.rider_id
  join public.vehicles v on v.id = a.vehicle_id
  where a.expires_at > now()
    and p.account_status = 'active'
    and v.status = 'approved'
    and not public.is_blocked_between(auth.uid(), a.rider_id)
  order by a.created_at desc;
end $$;

create or replace function public.book_ride_announcement(
  p_announcement_id uuid,
  p_seats integer default 1,
  p_payment_method public.payment_method default 'cash'
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.profiles;
  a public.ride_announcements;
  v public.vehicles;
  v_cat public.vehicle_categories;
  v_price numeric := public.setting_num('fuel.petrol_price_pkr');
  v_rate numeric := public.setting_num('commission.rate_percent');
  v_mileage numeric;
  c record;
  v_ride uuid;
  v_req uuid;
  v_exp timestamptz := now() + interval '1 hour';
begin
  perform public.expire_ride_announcements();
  perform public.expire_stale_bookings();
  p := public._assert_passenger_ok();

  select * into a from public.ride_announcements where id = p_announcement_id for update;
  if a.id is null or a.expires_at <= now() then
    raise exception 'This ride announcement has expired and was removed.';
  end if;
  if a.rider_id = p.id then raise exception 'You cannot book your own announcement'; end if;
  if p_seats < 1 or p_seats > a.seats_available then
    raise exception 'Only % seat(s) available on this announcement', a.seats_available;
  end if;
  if public.is_blocked_between(p.id, a.rider_id) then raise exception 'Booking unavailable'; end if;

  select * into v from public.vehicles where id = a.vehicle_id;
  select * into v_cat from public.vehicle_categories where code = v.category_code;
  v_mileage := coalesce(v.mileage_kmpl, v_cat.default_mileage_kmpl);
  select * into c from public.fuel_contribution(a.distance_km, v_mileage, v_price, a.seats_total, v_rate);

  update public.ride_announcements set seats_available = seats_available - p_seats where id = a.id;

  insert into public.rides(
    provider_id, vehicle_id, campus_id, origin_name, origin_lat, origin_lng,
    destination_name, destination_lat, destination_lng, pickup_point_name, pickup_lat, pickup_lng,
    departure_at, distance_km, route_distance_km, distance_source, seats_total, seats_available,
    fuel_price_pkr, mileage_kmpl, commission_rate, total_fuel_cost, per_seat_contribution,
    notes, helmet_available
  ) values (
    a.rider_id, a.vehicle_id, a.campus_id, a.origin_name, a.origin_lat, a.origin_lng,
    a.destination_name, a.destination_lat, a.destination_lng, a.origin_name, a.origin_lat, a.origin_lng,
    now() + interval '5 minutes', a.distance_km, a.distance_km, 'estimated', a.seats_total, a.seats_total,
    v_price, v_mileage, v_rate, c.total_fuel_cost, a.per_seat_contribution,
    a.message, v.category_code = 'bike'
  ) returning id into v_ride;

  insert into public.ride_requests(
    ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lng,
    dropoff_name, dropoff_lat, dropoff_lng, segment_km, quoted_contribution,
    quoted_commission, payment_method, message, expires_at
  ) values (
    v_ride, p.id, p_seats, a.origin_name, a.origin_lat, a.origin_lng,
    a.destination_name, a.destination_lat, a.destination_lng, a.distance_km,
    round(a.per_seat_contribution * p_seats, 2),
    round(a.per_seat_contribution * p_seats * v_rate / 100, 2),
    p_payment_method, 'Booked from rider announcement', v_exp
  ) returning id into v_req;

  update public.rides set seats_available = seats_available - p_seats where id = v_ride;
  update public.ride_requests set status = 'accepted', responded_at = now(), expires_at = v_exp where id = v_req;

  insert into public.ride_passengers(ride_id, request_id, passenger_id, seats, contribution_amount, commission_rate, payment_method, expires_at)
  values (v_ride, v_req, p.id, p_seats, round(a.per_seat_contribution * p_seats, 2), v_rate, p_payment_method, v_exp)
  returning id into v_req;

  insert into public.ride_otps(ride_passenger_id, passenger_id, start_otp, end_otp)
  values (v_req, p.id, public._random_otp(), public._random_otp());

  perform public._notify(
    a.rider_id,
    'booking_accepted',
    'Customer booked your announced ride',
    p.full_name || ' booked ' || p_seats || ' seat(s) from ' || a.origin_name || ' to ' || a.destination_name || ' (valid 1 hour).',
    jsonb_build_object('ride_id', v_ride, 'expires_at', v_exp)
  );
  return v_ride;
end $$;

-- ---------- 6. Hook Both 1-Hour Sweeps into Maintenance ----------------
create or replace function public.run_maintenance()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_exp int; v_ann int; v_loc int; v_res jsonb; v_commute int; v_inst int;
begin
  if not public.is_privileged_context() and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  v_ann := public.expire_ride_announcements();
  v_exp := public.expire_stale_bookings();
  delete from public.ride_locations where recorded_at < now() - make_interval(days => public.setting_num('location.retention_days')::int);
  get diagnostics v_loc = row_count;
  v_inst := public.expire_instant_requests();
  v_res := public.enforce_commission_rules();
  v_commute := public._notify_commute_matches();
  return v_res || jsonb_build_object(
    'announcements_deleted', v_ann,
    'bookings_expired', v_exp,
    'locations_purged', v_loc,
    'commute_notifications', v_commute,
    'instant_expired', v_inst
  );
end $$;

-- ---------- 7. RLS, Grants & Realtime --------------------------------
alter table public.ride_announcements enable row level security;
revoke all on public.ride_announcements from anon;

drop policy if exists ride_announcements_read on public.ride_announcements;
create policy ride_announcements_read on public.ride_announcements for select to authenticated
  using (expires_at > now() and not public.is_blocked_between(auth.uid(), rider_id));
grant select on public.ride_announcements to authenticated;

revoke execute on function public.expire_ride_announcements(), public.expire_stale_bookings(), public.tg_booking_default_expiry()
  from public, anon, authenticated;

grant execute on function
  public.announce_ride(uuid, text, float8, float8, text, float8, float8, integer, numeric, text, uuid),
  public.renew_ride_announcement(uuid),
  public.delete_ride_announcement(uuid),
  public.get_active_ride_announcements(),
  public.book_ride_announcement(uuid, integer, public.payment_method),
  public.run_maintenance()
to authenticated;
grant execute on all functions in schema public to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.ride_announcements;
  end if;
exception when duplicate_object then
  null;
end $$;
