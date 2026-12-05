-- =====================================================================
-- URS — vehicles, petrol contribution engine, rides, bookings, OTP,
-- payments, commission ledger, disputes, payouts, safety, ratings,
-- matching, statistics and maintenance.
-- All money is computed here from server-side settings snapshots.
-- =====================================================================

-- ---------- Geo helpers ---------------------------------------------
create or replace function public.haversine_km(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns float8 language sql immutable parallel safe as $$
  select 6371.0088 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- Shortest distance (km) from point P to segment AB (equirectangular, fine at city scale).
create or replace function public.point_segment_km(plat float8, plng float8, alat float8, alng float8, blat float8, blng float8)
returns float8 language plpgsql immutable parallel safe as $$
declare
  k float8 := cos(radians(alat)) * 111.32;
  px float8 := (plng - alng) * k; py float8 := (plat - alat) * 110.574;
  vx float8 := (blng - alng) * k; vy float8 := (blat - alat) * 110.574;
  len2 float8 := vx * vx + vy * vy;
  t float8;
begin
  if len2 = 0 then return sqrt(px * px + py * py); end if;
  t := greatest(0, least(1, (px * vx + py * vy) / len2));
  return sqrt(power(px - t * vx, 2) + power(py - t * vy, 2));
end $$;

-- Bounds a client/map-provided route distance by the straight-line
-- distance so that the contribution cannot be inflated arbitrarily.
create or replace function public.bounded_distance_km(olat float8, olng float8, dlat float8, dlng float8, p_claimed numeric)
returns numeric language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_straight numeric := public.haversine_km(olat, olng, dlat, dlng)::numeric;
begin
  if v_straight < 0.3 then raise exception 'Origin and destination are too close together'; end if;
  if p_claimed is null then
    return round(v_straight * public.setting_num('fuel.road_factor'), 2);
  end if;
  return round(greatest(v_straight, least(p_claimed, v_straight * public.setting_num('fuel.max_route_factor'))), 2);
end $$;

-- ---------- Petrol contribution engine ------------------------------
-- Fuel cost = distance / mileage × petrol price. Provider and every
-- offered seat share equally, so a passenger never pays more than an
-- equal share; unfilled seats are absorbed by the provider.
create or replace function public.fuel_contribution(p_distance_km numeric, p_mileage_kmpl numeric,
  p_petrol_price numeric, p_seats integer, p_commission_rate numeric)
returns table(total_fuel_cost numeric, per_seat_contribution numeric, commission_per_seat numeric, net_per_seat numeric)
language plpgsql immutable as $$
declare v_total numeric; v_seat numeric; v_comm numeric;
begin
  if p_distance_km <= 0 or p_mileage_kmpl <= 0 or p_petrol_price <= 0 or p_seats < 1 or p_commission_rate < 0 then
    raise exception 'Invalid fuel contribution inputs';
  end if;
  v_total := round(p_distance_km / p_mileage_kmpl * p_petrol_price, 2);
  v_seat := round(v_total / (p_seats + 1), 2);
  v_comm := round(v_seat * p_commission_rate / 100, 2);
  return query select v_total, v_seat, v_comm, v_seat - v_comm;
end $$;

-- Preview for the "Offer a ride" form (same maths as publish_ride).
create or replace function public.estimate_contribution(p_vehicle_id uuid, p_seats integer,
  olat float8, olng float8, dlat float8, dlng float8, p_distance_km numeric default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_vehicle public.vehicles; v_mileage numeric; v_dist numeric; r record;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle_id and owner_id = auth.uid();
  if v_vehicle.id is null then raise exception 'Vehicle not found'; end if;
  select coalesce(v_vehicle.mileage_kmpl, c.default_mileage_kmpl) into v_mileage
    from public.vehicle_categories c where c.code = v_vehicle.category_code;
  v_dist := public.bounded_distance_km(olat, olng, dlat, dlng, p_distance_km);
  select * into r from public.fuel_contribution(v_dist, v_mileage, public.setting_num('fuel.petrol_price_pkr'),
                                                 p_seats, public.setting_num('commission.rate_percent'));
  return jsonb_build_object('distance_km', v_dist, 'mileage_kmpl', v_mileage,
    'petrol_price_pkr', public.setting_num('fuel.petrol_price_pkr'),
    'commission_rate', public.setting_num('commission.rate_percent'),
    'seats', p_seats, 'total_fuel_cost', r.total_fuel_cost, 'per_seat_contribution', r.per_seat_contribution,
    'commission_per_seat', r.commission_per_seat, 'net_per_seat', r.net_per_seat);
end $$;

-- ---------- Vehicles -------------------------------------------------
create or replace function public._vehicle_docs_complete(p_vehicle uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.vehicle_documents where vehicle_id = p_vehicle and doc_type = 'vehicle_photo')
     and exists (select 1 from public.vehicle_documents where vehicle_id = p_vehicle and doc_type = 'registration_book')
     and ((select ownership_status from public.vehicles where id = p_vehicle) = 'owned'
          or exists (select 1 from public.vehicle_documents where vehicle_id = p_vehicle and doc_type = 'authorization_letter'));
$$;

-- Step 3–4 of the registration flow: snapshot the fee and open a payment.
create or replace function public.create_vehicle_registration_payment(p_vehicle_id uuid, p_method public.payment_method,
  p_provider text default 'manual', p_receipt_path text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_vehicle public.vehicles; v_fee record; v_payment uuid; v_mode text := public.setting_text('payments.mode');
  v_status public.payment_status;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle_id for update;
  if v_vehicle.id is null or v_vehicle.owner_id <> auth.uid() then raise exception 'Vehicle not found'; end if;
  if v_vehicle.status not in ('draft', 'payment_pending') then raise exception 'This vehicle is not awaiting payment'; end if;
  if exists (select 1 from public.vehicle_registration_payments where vehicle_id = p_vehicle_id and status = 'succeeded') then
    raise exception 'Registration fee already paid';
  end if;
  if not public._vehicle_docs_complete(p_vehicle_id) then
    raise exception 'Upload the vehicle photo, registration book and (if authorised) the authorisation letter first';
  end if;
  if not (public.setting_value('payments.methods') ? p_method::text) then
    raise exception 'Payment method % is currently disabled', p_method;
  end if;

  if p_method = 'digital' then
    if p_provider not in ('sandbox', 'easypaisa', 'jazzcash') then raise exception 'Unknown payment provider'; end if;
    if v_mode = 'live' and p_provider = 'sandbox' then raise exception 'Sandbox payments are disabled in live mode'; end if;
    if v_mode = 'sandbox' and p_provider <> 'sandbox' then raise exception 'Live gateways are not activated'; end if;
    v_status := 'initiated';
  else
    if p_receipt_path is null or p_receipt_path not like auth.uid()::text || '/%' then
      raise exception 'Upload a payment receipt for manual verification';
    end if;
    p_provider := 'manual';
    v_status := 'pending_verification';
  end if;

  select * into v_fee from public.current_vehicle_fee(v_vehicle.category_code);
  if v_fee.fee_setting_id is null then raise exception 'No registration fee configured for this category'; end if;

  -- Supersede any unfinished attempt for this vehicle.
  update public.payments set status = 'cancelled'
    where id in (select payment_id from public.vehicle_registration_payments
                 where vehicle_id = p_vehicle_id and status in ('initiated', 'pending_verification'));
  update public.vehicle_registration_payments set status = 'cancelled'
    where vehicle_id = p_vehicle_id and status in ('initiated', 'pending_verification');

  if v_fee.fee_amount = 0 then
    update public.vehicles set status = 'under_review' where id = p_vehicle_id;
    perform public._audit('vehicle_submitted_no_fee', 'vehicle', p_vehicle_id::text);
    return jsonb_build_object('payment_id', null, 'amount', 0, 'status', 'waived');
  end if;

  insert into public.payments(payer_id, purpose, amount, method, provider, status, is_test, idempotency_key, receipt_path, vehicle_id)
  values (auth.uid(), 'vehicle_registration', v_fee.fee_amount, p_method, p_provider, v_status,
          p_provider = 'sandbox', 'vrp:' || p_vehicle_id || ':' || gen_random_uuid(), p_receipt_path, p_vehicle_id)
  returning id into v_payment;
  insert into public.vehicle_registration_payments(vehicle_id, payer_id, category_code, fee_setting_id, fee_amount, payment_id, status)
  values (p_vehicle_id, auth.uid(), v_vehicle.category_code, v_fee.fee_setting_id, v_fee.fee_amount, v_payment, v_status);
  update public.vehicles set status = 'payment_pending' where id = p_vehicle_id;

  if v_status = 'pending_verification' then
    perform public._notify_admins((select campus_id from public.profiles where id = auth.uid()), 'payment_verification',
      'Registration payment to verify', 'A vehicle registration receipt was uploaded', jsonb_build_object('payment_id', v_payment));
  end if;
  return jsonb_build_object('payment_id', v_payment, 'amount', v_fee.fee_amount, 'status', v_status,
                            'provider', p_provider, 'is_test', p_provider = 'sandbox');
end $$;

-- Owner resubmits a rejected (already paid) vehicle after fixing documents.
create or replace function public.resubmit_vehicle(p_vehicle_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.vehicles;
begin
  select * into v from public.vehicles where id = p_vehicle_id for update;
  if v.id is null or v.owner_id <> auth.uid() then raise exception 'Vehicle not found'; end if;
  if v.status <> 'rejected' then raise exception 'Only rejected vehicles can be resubmitted'; end if;
  if not exists (select 1 from public.vehicle_registration_payments where vehicle_id = v.id and status = 'succeeded') then
    update public.vehicles set status = 'payment_pending' where id = v.id;
    return;
  end if;
  if not public._vehicle_docs_complete(v.id) then raise exception 'Vehicle documents are incomplete'; end if;
  update public.vehicles set status = 'under_review', rejection_reason = null where id = v.id;
  perform public._audit('vehicle_resubmitted', 'vehicle', v.id::text);
end $$;

create or replace function public.admin_review_vehicle(p_vehicle_id uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.vehicles; o public.profiles;
begin
  select * into v from public.vehicles where id = p_vehicle_id for update;
  if v.id is null then raise exception 'Vehicle not found'; end if;
  perform public._require_admin_for_profile(v.owner_id);
  select * into o from public.profiles where id = v.owner_id;
  if v.status <> 'under_review' then raise exception 'Vehicle is not under review'; end if;

  if p_approve then
    if not exists (select 1 from public.vehicle_registration_payments where vehicle_id = v.id and status = 'succeeded')
       and (select fee_amount from public.current_vehicle_fee(v.category_code)) > 0 then
      raise exception 'Unpaid vehicles cannot be approved';
    end if;
    if o.verification_status <> 'verified' then raise exception 'Owner identity is not verified'; end if;
    if o.licence_status <> 'verified' then raise exception 'Owner driving licence is not verified'; end if;
    update public.vehicles set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(),
      approved_at = now(), rejection_reason = null where id = v.id;
    update public.vehicle_documents set status = 'approved' where vehicle_id = v.id;
    insert into public.user_roles(user_id, role, granted_by) values (v.owner_id, 'provider', auth.uid()) on conflict do nothing;
    if o.provider_status = 'inactive' then
      update public.profiles set provider_status = 'active' where id = o.id;
    end if;
  else
    if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required when rejecting'; end if;
    update public.vehicles set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(),
      rejection_reason = p_reason where id = v.id;
  end if;
  perform public._audit(case when p_approve then 'vehicle_approved' else 'vehicle_rejected' end, 'vehicle', v.id::text,
                        jsonb_build_object('reason', p_reason, 'plate', v.plate_normalized));
  perform public._notify(v.owner_id, 'vehicle_review',
    case when p_approve then 'Vehicle approved' else 'Vehicle rejected' end,
    case when p_approve then v.make || ' ' || v.model || ' (' || v.plate_number || ') is approved. You can now offer rides.'
         else 'Your vehicle was rejected: ' || p_reason end, jsonb_build_object('vehicle_id', v.id));
end $$;

create or replace function public.admin_set_vehicle_suspended(p_vehicle_id uuid, p_suspend boolean, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.vehicles; v_ride record;
begin
  select * into v from public.vehicles where id = p_vehicle_id for update;
  if v.id is null then raise exception 'Vehicle not found'; end if;
  perform public._require_admin_for_profile(v.owner_id);
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  if p_suspend then
    if v.status <> 'approved' then raise exception 'Only approved vehicles can be suspended'; end if;
    update public.vehicles set status = 'suspended', rejection_reason = p_reason where id = v.id;
    for v_ride in select id from public.rides where vehicle_id = v.id and status = 'scheduled' loop
      perform public._cancel_ride(v_ride.id, 'Vehicle suspended by administrator');
    end loop;
  else
    if v.status <> 'suspended' then raise exception 'Vehicle is not suspended'; end if;
    update public.vehicles set status = 'approved', rejection_reason = null where id = v.id;
  end if;
  perform public._audit(case when p_suspend then 'vehicle_suspended' else 'vehicle_reinstated' end, 'vehicle', v.id::text,
                        jsonb_build_object('reason', p_reason));
  perform public._notify(v.owner_id, 'vehicle_status',
    case when p_suspend then 'Vehicle suspended' else 'Vehicle reinstated' end, p_reason);
end $$;

-- ---------- Rides ----------------------------------------------------
create or replace function public._assert_can_publish(p_vehicle_id uuid) returns public.vehicles
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p public.profiles; v public.vehicles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Profile not found'; end if;
  if p.account_status <> 'active' then raise exception 'Your account is not active'; end if;
  if p.verification_status <> 'verified' then raise exception 'Verify your university identity first'; end if;
  if p.licence_status <> 'verified' then raise exception 'Your driving licence must be verified'; end if;
  if p.provider_status = 'suspended_dues' then raise exception 'Ride publishing is suspended until overdue commission is settled'; end if;
  if p.provider_status = 'suspended_admin' then raise exception 'Your ride provider privileges are suspended'; end if;
  select * into v from public.vehicles where id = p_vehicle_id and owner_id = p.id;
  if v.id is null then raise exception 'Vehicle not found'; end if;
  if v.status <> 'approved' then raise exception 'Vehicle is not approved'; end if;
  return v;
end $$;

create or replace function public.publish_ride(
  p_vehicle_id uuid,
  p_origin_name text, p_origin_lat float8, p_origin_lng float8,
  p_destination_name text, p_destination_lat float8, p_destination_lng float8,
  p_pickup_name text, p_departure_at timestamptz, p_seats integer,
  p_pickup_lat float8 default null, p_pickup_lng float8 default null,
  p_distance_km numeric default null, p_distance_source text default 'estimated',
  p_notes text default null, p_stops jsonb default '[]'::jsonb,
  p_helmet_available boolean default false, p_campus_id uuid default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.vehicles; v_cat public.vehicle_categories; v_dist numeric; v_mileage numeric;
  v_price numeric := public.setting_num('fuel.petrol_price_pkr');
  v_rate numeric := public.setting_num('commission.rate_percent');
  r record; v_id uuid; v_stop jsonb; v_seq int := 0;
begin
  v := public._assert_can_publish(p_vehicle_id);
  select * into v_cat from public.vehicle_categories where code = v.category_code;
  if coalesce(trim(p_origin_name), '') = '' or coalesce(trim(p_destination_name), '') = '' or coalesce(trim(p_pickup_name), '') = '' then
    raise exception 'Origin, destination and pickup point are required';
  end if;
  if p_seats < 1 or p_seats > least(v.passenger_capacity, v_cat.max_passengers) then
    raise exception 'Seats must be between 1 and %', least(v.passenger_capacity, v_cat.max_passengers);
  end if;
  if p_departure_at < now() + interval '10 minutes' then raise exception 'Departure must be at least 10 minutes from now'; end if;
  if p_departure_at > now() + make_interval(days => public.setting_num('booking.max_days_ahead')::int) then
    raise exception 'Departure is too far in the future';
  end if;
  if exists (select 1 from public.rides where provider_id = auth.uid() and status in ('scheduled', 'in_progress')
             and abs(extract(epoch from departure_at - p_departure_at)) < 3600) then
    raise exception 'You already have a ride within an hour of this departure';
  end if;
  if p_distance_source not in ('estimated', 'mapbox', 'google') then p_distance_source := 'estimated'; end if;
  if jsonb_typeof(coalesce(p_stops, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_stops, '[]'::jsonb)) > 5 then
    raise exception 'At most 5 route stops';
  end if;

  v_dist := public.bounded_distance_km(p_origin_lat, p_origin_lng, p_destination_lat, p_destination_lng, p_distance_km);
  if p_distance_km is null then p_distance_source := 'estimated'; end if;
  v_mileage := coalesce(v.mileage_kmpl, v_cat.default_mileage_kmpl);
  select * into r from public.fuel_contribution(v_dist, v_mileage, v_price, p_seats, v_rate);

  insert into public.rides(provider_id, vehicle_id, campus_id, origin_name, origin_lat, origin_lng,
    destination_name, destination_lat, destination_lng, pickup_point_name, pickup_lat, pickup_lng, departure_at,
    distance_km, distance_source, seats_total, seats_available, fuel_price_pkr, mileage_kmpl, commission_rate,
    total_fuel_cost, per_seat_contribution, notes, helmet_available)
  values (auth.uid(), v.id, coalesce(p_campus_id, (select campus_id from public.profiles where id = auth.uid())),
    trim(p_origin_name), p_origin_lat, p_origin_lng, trim(p_destination_name), p_destination_lat, p_destination_lng,
    trim(p_pickup_name), p_pickup_lat, p_pickup_lng, p_departure_at, v_dist, p_distance_source, p_seats, p_seats,
    v_price, v_mileage, v_rate, r.total_fuel_cost, r.per_seat_contribution, nullif(trim(p_notes), ''),
    coalesce(p_helmet_available, false))
  returning id into v_id;

  for v_stop in select * from jsonb_array_elements(coalesce(p_stops, '[]'::jsonb)) loop
    v_seq := v_seq + 1;
    insert into public.ride_stops(ride_id, seq, name, lat, lng)
    values (v_id, v_seq, v_stop->>'name', (v_stop->>'lat')::float8, (v_stop->>'lng')::float8);
  end loop;

  perform public._audit('ride_published', 'ride', v_id::text,
    jsonb_build_object('distance_km', v_dist, 'per_seat', r.per_seat_contribution));
  return v_id;
end $$;

-- Edits are restricted once passengers are confirmed: only notes, and
-- seat increases (within capacity) remain possible.
create or replace function public.update_ride(p_ride_id uuid, p_departure_at timestamptz default null,
  p_pickup_name text default null, p_notes text default null, p_seats integer default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  rd public.rides; v public.vehicles; v_booked int; v_has_live boolean; r record;
begin
  select * into rd from public.rides where id = p_ride_id for update;
  if rd.id is null or rd.provider_id <> auth.uid() then raise exception 'Ride not found'; end if;
  if rd.status <> 'scheduled' then raise exception 'Only scheduled rides can be edited'; end if;
  v_booked := rd.seats_total - rd.seats_available;
  v_has_live := exists (select 1 from public.ride_requests where ride_id = rd.id and status in ('pending', 'accepted'));

  if (p_departure_at is not null and p_departure_at <> rd.departure_at)
     or (p_pickup_name is not null and p_pickup_name <> rd.pickup_point_name) then
    if v_has_live then raise exception 'Departure time and pickup cannot change once passengers have requested or booked'; end if;
    if p_departure_at is not null and p_departure_at < now() + interval '10 minutes' then
      raise exception 'Departure must be at least 10 minutes from now';
    end if;
  end if;

  if p_seats is not null and p_seats <> rd.seats_total then
    select * into v from public.vehicles where id = rd.vehicle_id;
    if p_seats < greatest(1, v_booked) or p_seats > v.passenger_capacity then
      raise exception 'Seats must be between % and %', greatest(1, v_booked), v.passenger_capacity;
    end if;
    if v_booked > 0 and p_seats < rd.seats_total then raise exception 'Seats cannot be reduced after bookings'; end if;
    if v_booked = 0 then
      select * into r from public.fuel_contribution(rd.distance_km, rd.mileage_kmpl, rd.fuel_price_pkr, p_seats, rd.commission_rate);
      rd.per_seat_contribution := r.per_seat_contribution;
    end if;
  end if;

  update public.rides set
    departure_at = coalesce(p_departure_at, departure_at),
    pickup_point_name = coalesce(nullif(trim(p_pickup_name), ''), pickup_point_name),
    notes = coalesce(p_notes, notes),
    seats_total = coalesce(p_seats, seats_total),
    seats_available = coalesce(p_seats, seats_total) - v_booked,
    per_seat_contribution = rd.per_seat_contribution
  where id = rd.id;
  perform public._audit('ride_updated', 'ride', rd.id::text);
end $$;

create or replace function public._cancel_ride(p_ride_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare rd public.rides; v_req record; v_late boolean;
begin
  select * into rd from public.rides where id = p_ride_id for update;
  if rd.status <> 'scheduled' then raise exception 'Only scheduled rides can be cancelled'; end if;
  v_late := rd.departure_at - now() < make_interval(mins => public.setting_num('cancellation.provider_cutoff_minutes')::int);
  for v_req in select id, passenger_id, status from public.ride_requests
               where ride_id = rd.id and status in ('pending', 'accepted') loop
    perform public._notify(v_req.passenger_id, 'ride_cancelled', 'Ride cancelled',
      'Your ride to ' || rd.destination_name || ' was cancelled: ' || p_reason, jsonb_build_object('ride_id', rd.id));
  end loop;
  update public.ride_requests set status = 'cancelled_by_provider', response_note = p_reason
    where ride_id = rd.id and status in ('pending', 'accepted');
  update public.ride_passengers set status = 'cancelled' where ride_id = rd.id and status = 'confirmed';
  update public.rides set status = 'cancelled', cancel_reason = p_reason, cancelled_at = now() where id = rd.id;
  perform public._audit(case when v_late and rd.seats_available < rd.seats_total then 'ride_cancelled_late' else 'ride_cancelled' end,
                        'ride', rd.id::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.cancel_ride(p_ride_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.rides where id = p_ride_id and provider_id = auth.uid()) then
    raise exception 'Ride not found';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason for cancelling'; end if;
  perform public._cancel_ride(p_ride_id, trim(p_reason));
end $$;

-- ---------- Booking ---------------------------------------------------
create or replace function public._assert_passenger_ok() returns public.profiles
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Profile not found'; end if;
  if p.account_status <> 'active' then raise exception 'Your account is not active'; end if;
  if p.verification_status <> 'verified' then raise exception 'Verify your university identity before booking'; end if;
  return p;
end $$;

create or replace function public.is_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.user_blocks
                 where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;

-- Quote for a passenger segment; also used by the booking dialog.
create or replace function public.quote_booking(p_ride_id uuid, p_seats integer,
  p_pickup_lat float8 default null, p_pickup_lng float8 default null,
  p_dropoff_lat float8 default null, p_dropoff_lng float8 default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare rd public.rides; v_seg numeric; v_frac numeric := 1; v_amount numeric; v_comm numeric;
begin
  select * into rd from public.rides where id = p_ride_id;
  if rd.id is null then raise exception 'Ride not found'; end if;
  if p_seats < 1 then raise exception 'Invalid seats'; end if;
  if p_dropoff_lat is not null and p_dropoff_lng is not null then
    v_seg := least(rd.distance_km, round(public.haversine_km(coalesce(p_pickup_lat, rd.origin_lat), coalesce(p_pickup_lng, rd.origin_lng),
                    p_dropoff_lat, p_dropoff_lng)::numeric * public.setting_num('fuel.road_factor'), 2));
    v_frac := greatest(0.25, least(1, v_seg / rd.distance_km));
  end if;
  v_amount := round(rd.per_seat_contribution * p_seats * v_frac, 2);
  v_comm := round(v_amount * rd.commission_rate / 100, 2);
  return jsonb_build_object('per_seat_contribution', rd.per_seat_contribution, 'seats', p_seats,
    'segment_km', coalesce(v_seg, rd.distance_km), 'segment_fraction', round(v_frac, 4),
    'contribution', v_amount, 'commission_rate', rd.commission_rate, 'commission', v_comm,
    'provider_share', v_amount - v_comm, 'total_fuel_cost', rd.total_fuel_cost,
    'distance_km', rd.distance_km, 'petrol_price_pkr', rd.fuel_price_pkr, 'mileage_kmpl', rd.mileage_kmpl);
end $$;

create or replace function public.request_booking(p_ride_id uuid, p_seats integer,
  p_pickup_name text, p_dropoff_name text,
  p_pickup_lat float8 default null, p_pickup_lng float8 default null,
  p_dropoff_lat float8 default null, p_dropoff_lng float8 default null,
  p_payment_method public.payment_method default 'cash', p_message text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.profiles; rd public.rides; q jsonb; v_id uuid; v_prov public.profiles;
begin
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

  q := public.quote_booking(p_ride_id, p_seats, p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng);
  begin
    insert into public.ride_requests(ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lng,
      dropoff_name, dropoff_lat, dropoff_lng, segment_km, quoted_contribution, quoted_commission, payment_method, message)
    values (rd.id, p.id, p_seats, trim(p_pickup_name), p_pickup_lat, p_pickup_lng, trim(p_dropoff_name), p_dropoff_lat, p_dropoff_lng,
      (q->>'segment_km')::numeric, (q->>'contribution')::numeric, (q->>'commission')::numeric, p_payment_method,
      nullif(trim(p_message), ''))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already have an active booking request for this ride' using errcode = '23505';
  end;
  perform public._notify(rd.provider_id, 'booking_request', 'New booking request',
    p.full_name || ' requested ' || p_seats || ' seat(s) to ' || trim(p_dropoff_name),
    jsonb_build_object('ride_id', rd.id, 'request_id', v_id));
  return v_id;
end $$;

create or replace function public._random_otp() returns text
language sql volatile security definer set search_path = public, extensions, pg_temp as $$
  select lpad(((('x' || encode(extensions.gen_random_bytes(3), 'hex'))::bit(24)::int) % 10000)::text, 4, '0');
$$;

-- Atomic accept: the ride row is locked so concurrent accepts can never overbook.
create or replace function public.respond_booking(p_request_id uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare rq public.ride_requests; rd public.rides; v_trip uuid;
begin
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
  update public.ride_requests set status = 'accepted', response_note = nullif(trim(p_note), ''), responded_at = now() where id = rq.id;
  insert into public.ride_passengers(ride_id, request_id, passenger_id, seats, contribution_amount, commission_rate, payment_method)
  values (rd.id, rq.id, rq.passenger_id, rq.seats, rq.quoted_contribution, rd.commission_rate, rq.payment_method)
  returning id into v_trip;
  insert into public.ride_otps(ride_passenger_id, passenger_id, start_otp, end_otp)
  values (v_trip, rq.passenger_id, public._random_otp(), public._random_otp());

  -- Requests that can no longer fit are declined automatically.
  update public.ride_requests set status = 'rejected', response_note = 'Ride is full', responded_at = now()
    where ride_id = rd.id and status = 'pending' and seats > rd.seats_available - rq.seats;

  perform public._notify(rq.passenger_id, 'booking_accepted', 'Booking confirmed',
    'Your seat to ' || rd.destination_name || ' is confirmed. Pickup: ' || rd.pickup_point_name || ' at ' ||
    to_char(rd.departure_at at time zone 'Asia/Karachi', 'DD Mon HH24:MI'), jsonb_build_object('ride_id', rd.id, 'trip_id', v_trip));
end $$;

create or replace function public.cancel_booking(p_request_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare rq public.ride_requests; rd public.rides; v_late boolean;
begin
  select * into rq from public.ride_requests where id = p_request_id;
  if rq.id is null or rq.passenger_id <> auth.uid() then raise exception 'Booking not found'; end if;
  select * into rd from public.rides where id = rq.ride_id for update;
  select * into rq from public.ride_requests where id = p_request_id for update;
  if rq.status = 'pending' then
    update public.ride_requests set status = 'cancelled_by_passenger', response_note = p_reason where id = rq.id;
  elsif rq.status = 'accepted' then
    if rd.status <> 'scheduled' then raise exception 'The ride has already started'; end if;
    v_late := rd.departure_at - now() < make_interval(mins => public.setting_num('cancellation.passenger_cutoff_minutes')::int);
    update public.ride_requests set status = 'cancelled_by_passenger', response_note = p_reason where id = rq.id;
    update public.ride_passengers set status = 'cancelled' where request_id = rq.id;
    update public.rides set seats_available = seats_available + rq.seats where id = rd.id;
    perform public._audit(case when v_late then 'booking_cancelled_late' else 'booking_cancelled' end, 'ride_request', rq.id::text,
                          jsonb_build_object('reason', p_reason));
  else
    raise exception 'This booking cannot be cancelled (%)', rq.status;
  end if;
  perform public._notify(rd.provider_id, 'booking_cancelled', 'Booking cancelled',
    'A passenger cancelled their booking for your ride to ' || rd.destination_name, jsonb_build_object('ride_id', rd.id));
end $$;

-- ---------- Trip lifecycle (OTP) -------------------------------------
create or replace function public.start_ride(p_ride_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare rd public.rides; v_p record;
begin
  select * into rd from public.rides where id = p_ride_id for update;
  if rd.id is null or rd.provider_id <> auth.uid() then raise exception 'Ride not found'; end if;
  if rd.status <> 'scheduled' then raise exception 'Ride is %', rd.status; end if;
  if now() < rd.departure_at - make_interval(mins => public.setting_num('ride.start_window_minutes')::int) then
    raise exception 'Too early to start this ride';
  end if;
  if not exists (select 1 from public.ride_passengers where ride_id = rd.id and status = 'confirmed') then
    raise exception 'No confirmed passengers. Cancel the ride instead.';
  end if;
  update public.rides set status = 'in_progress', started_at = now() where id = rd.id;
  update public.ride_requests set status = 'expired' where ride_id = rd.id and status = 'pending';
  for v_p in select passenger_id from public.ride_passengers where ride_id = rd.id and status = 'confirmed' loop
    perform public._notify(v_p.passenger_id, 'ride_started', 'Your ride has started',
      'Share your start OTP with the driver at pickup. Live tracking is available.', jsonb_build_object('ride_id', rd.id));
  end loop;
end $$;

-- Returns false (instead of raising) on a wrong OTP so the failed-attempt
-- counter is committed; callers surface the error to the user.
create or replace function public._check_otp(p_trip uuid, p_otp text, p_kind text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.ride_otps;
begin
  select * into o from public.ride_otps where ride_passenger_id = p_trip for update;
  if o.ride_passenger_id is null then raise exception 'OTP not found'; end if;
  if o.failed_attempts >= 5 then raise exception 'Too many incorrect OTP attempts. Contact support.'; end if;
  if (p_kind = 'start' and o.start_otp <> coalesce(p_otp, '')) or (p_kind = 'end' and o.end_otp <> coalesce(p_otp, '')) then
    update public.ride_otps set failed_attempts = failed_attempts + 1 where ride_passenger_id = p_trip;
    return false;
  end if;
  update public.ride_otps set failed_attempts = 0,
    start_used_at = case when p_kind = 'start' then now() else start_used_at end,
    end_used_at = case when p_kind = 'end' then now() else end_used_at end
  where ride_passenger_id = p_trip;
  return true;
end $$;

create or replace function public.verify_pickup(p_trip_id uuid, p_otp text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ride_passengers; rd public.rides;
begin
  select * into t from public.ride_passengers where id = p_trip_id for update;
  select * into rd from public.rides where id = t.ride_id;
  if t.id is null or rd.provider_id <> auth.uid() then raise exception 'Trip not found'; end if;
  if rd.status <> 'in_progress' then raise exception 'Start the ride first'; end if;
  if t.status <> 'confirmed' then raise exception 'Passenger is already %', t.status; end if;
  if not public._check_otp(t.id, p_otp, 'start') then return false; end if;
  update public.ride_passengers set status = 'picked_up', picked_up_at = now() where id = t.id;
  return true;
end $$;

-- Cash: record the contribution and the provider's commission liability.
create or replace function public._record_cash_contribution(p_trip uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ride_passengers; rd public.rides; v_pay uuid; v_comm_amt numeric; v_comm uuid;
begin
  select * into t from public.ride_passengers where id = p_trip;
  select * into rd from public.rides where id = t.ride_id;
  if exists (select 1 from public.payments where ride_passenger_id = t.id and purpose = 'ride_contribution' and status = 'succeeded') then
    raise exception 'Contribution already recorded';
  end if;
  update public.payments set status = 'cancelled'
    where ride_passenger_id = t.id and purpose = 'ride_contribution' and status in ('initiated', 'pending_verification');
  v_comm_amt := round(t.contribution_amount * t.commission_rate / 100, 2);
  insert into public.payments(payer_id, payee_id, purpose, amount, method, provider, status, idempotency_key,
                              ride_passenger_id, verified_by, verified_at)
  values (t.passenger_id, rd.provider_id, 'ride_contribution', t.contribution_amount, 'cash', 'cash', 'succeeded',
          'cash:' || t.id, t.id, auth.uid(), now())
  returning id into v_pay;
  insert into public.commissions(ride_passenger_id, ride_id, provider_id, payment_id, gross_amount, rate, commission_amount,
                                 collection, status, due_at)
  values (t.id, rd.id, rd.provider_id, v_pay, t.contribution_amount, t.commission_rate, v_comm_amt, 'cash_liability',
          case when v_comm_amt > 0 then 'outstanding'::public.commission_status else 'settled' end,
          now() + make_interval(days => public.setting_num('commission.due_days')::int))
  returning id into v_comm;
  perform public._ledger(rd.provider_id, 'provider_commission_payable', v_comm_amt, 'commission_cash_liability',
    'Commission on cash contribution (' || t.commission_rate || '%)', v_pay, v_comm, t.id);
end $$;

create or replace function public.complete_trip(p_trip_id uuid, p_otp text, p_cash_collected boolean default false)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ride_passengers; rd public.rides;
begin
  select * into t from public.ride_passengers where id = p_trip_id for update;
  select * into rd from public.rides where id = t.ride_id;
  if t.id is null or rd.provider_id <> auth.uid() then raise exception 'Trip not found'; end if;
  if t.status <> 'picked_up' then raise exception 'Passenger has not been picked up'; end if;
  if t.payment_method = 'cash' and not p_cash_collected then
    raise exception 'Confirm that the cash contribution was collected';
  end if;
  if not public._check_otp(t.id, p_otp, 'end') then return false; end if;
  update public.ride_passengers set status = 'completed', completed_at = now() where id = t.id;
  if t.payment_method = 'cash' then
    perform public._record_cash_contribution(t.id);
  else
    perform public._notify(t.passenger_id, 'payment_due', 'Trip completed — payment due',
      'Please pay your contribution of Rs. ' || t.contribution_amount || ' in the app.', jsonb_build_object('trip_id', t.id));
  end if;
  perform public._notify(t.passenger_id, 'trip_completed', 'Trip completed', 'Please rate your ride provider.',
    jsonb_build_object('trip_id', t.id, 'ride_id', rd.id));
  return true;
end $$;

-- A digital trip the passenger paid in cash instead.
create or replace function public.mark_trip_paid_cash(p_trip_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ride_passengers; rd public.rides;
begin
  select * into t from public.ride_passengers where id = p_trip_id for update;
  select * into rd from public.rides where id = t.ride_id;
  if t.id is null or rd.provider_id <> auth.uid() then raise exception 'Trip not found'; end if;
  if t.status <> 'completed' then raise exception 'Trip is not completed'; end if;
  perform public._record_cash_contribution(t.id);
end $$;

create or replace function public.mark_no_show(p_trip_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ride_passengers; rd public.rides;
begin
  select * into t from public.ride_passengers where id = p_trip_id for update;
  select * into rd from public.rides where id = t.ride_id;
  if t.id is null or rd.provider_id <> auth.uid() then raise exception 'Trip not found'; end if;
  if rd.status <> 'in_progress' or t.status <> 'confirmed' then raise exception 'Cannot mark this passenger as no-show'; end if;
  if now() < rd.departure_at + interval '10 minutes' then raise exception 'Wait at least 10 minutes after departure time'; end if;
  update public.ride_passengers set status = 'no_show' where id = t.id;
  perform public._audit('passenger_no_show', 'ride_passenger', t.id::text);
  perform public._notify(t.passenger_id, 'no_show', 'Marked as no-show',
    'The ride provider marked you as a no-show. Contact support if this is wrong.', jsonb_build_object('ride_id', rd.id));
end $$;

create or replace function public.complete_ride(p_ride_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare rd public.rides;
begin
  select * into rd from public.rides where id = p_ride_id for update;
  if rd.id is null or rd.provider_id <> auth.uid() then raise exception 'Ride not found'; end if;
  if rd.status <> 'in_progress' then raise exception 'Ride is not in progress'; end if;
  if exists (select 1 from public.ride_passengers where ride_id = rd.id and status in ('confirmed', 'picked_up')) then
    raise exception 'Complete or mark every passenger before ending the ride';
  end if;
  update public.rides set status = 'completed', completed_at = now() where id = rd.id;
end $$;

-- ---------- Payments --------------------------------------------------
create or replace function public.initiate_ride_payment(p_trip_id uuid, p_provider text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ride_passengers; rd public.rides; v_id uuid; v_mode text := public.setting_text('payments.mode');
begin
  select * into t from public.ride_passengers where id = p_trip_id for update;
  if t.id is null or t.passenger_id <> auth.uid() then raise exception 'Trip not found'; end if;
  if t.status <> 'completed' or t.payment_method <> 'digital' then raise exception 'No digital payment is due for this trip'; end if;
  if p_provider not in ('sandbox', 'easypaisa', 'jazzcash') then raise exception 'Unknown payment provider'; end if;
  if (v_mode = 'live') = (p_provider = 'sandbox') then raise exception 'Payment provider not available in % mode', v_mode; end if;
  if exists (select 1 from public.payments where ride_passenger_id = t.id and purpose = 'ride_contribution' and status = 'succeeded') then
    raise exception 'Already paid';
  end if;
  select * into rd from public.rides where id = t.ride_id;
  update public.payments set status = 'cancelled'
    where ride_passenger_id = t.id and purpose = 'ride_contribution' and status = 'initiated';
  insert into public.payments(payer_id, payee_id, purpose, amount, method, provider, status, is_test, idempotency_key, ride_passenger_id)
  values (t.passenger_id, rd.provider_id, 'ride_contribution', t.contribution_amount, 'digital', p_provider, 'initiated',
          p_provider = 'sandbox', 'ride:' || t.id || ':' || gen_random_uuid(), t.id)
  returning id into v_id;
  return jsonb_build_object('payment_id', v_id, 'amount', t.contribution_amount, 'provider', p_provider);
end $$;

create table if not exists public.commission_settlement_items (
  payment_id     uuid not null references public.payments(id),
  commission_id  uuid not null references public.commissions(id),
  primary key (payment_id, commission_id)
);

create or replace function public.initiate_commission_settlement(p_commission_ids uuid[], p_provider text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_total numeric; v_count int; v_id uuid; v_mode text := public.setting_text('payments.mode');
begin
  if p_provider not in ('sandbox', 'easypaisa', 'jazzcash') then raise exception 'Unknown payment provider'; end if;
  if (v_mode = 'live') = (p_provider = 'sandbox') then raise exception 'Payment provider not available in % mode', v_mode; end if;
  select count(*), sum(commission_amount) into v_count, v_total from public.commissions
    where id = any(p_commission_ids) and provider_id = auth.uid() and status = 'outstanding';
  if v_count = 0 or v_count <> cardinality(p_commission_ids) then raise exception 'Select outstanding commissions only'; end if;
  insert into public.payments(payer_id, purpose, amount, method, provider, status, is_test, idempotency_key)
  values (auth.uid(), 'commission_settlement', v_total, 'digital', p_provider, 'initiated', p_provider = 'sandbox',
          'comm:' || auth.uid() || ':' || gen_random_uuid())
  returning id into v_id;
  insert into public.commission_settlement_items(payment_id, commission_id) select v_id, unnest(p_commission_ids);
  return jsonb_build_object('payment_id', v_id, 'amount', v_total, 'provider', p_provider);
end $$;

-- Single place where a payment becomes successful. Idempotent.
create or replace function public._apply_payment_success(p_payment_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  pay public.payments; t public.ride_passengers; v_comm_amt numeric; v_comm uuid; c record; v_vehicle public.vehicles;
begin
  select * into pay from public.payments where id = p_payment_id for update;
  if pay.status = 'succeeded' then return; end if;
  if pay.status not in ('initiated', 'pending_verification') then
    raise exception 'Payment cannot succeed from status %', pay.status;
  end if;
  update public.payments set status = 'succeeded', verified_at = now(), verified_by = auth.uid() where id = pay.id;

  if pay.purpose = 'vehicle_registration' then
    update public.vehicle_registration_payments set status = 'succeeded' where payment_id = pay.id;
    select * into v_vehicle from public.vehicles where id = pay.vehicle_id for update;
    if v_vehicle.status in ('draft', 'payment_pending') then
      update public.vehicles set status = 'under_review' where id = v_vehicle.id;
    end if;
    perform public._ledger(pay.payer_id, 'platform_registration_fees', pay.amount, 'registration_fee',
      'Vehicle registration fee' || case when pay.is_test then ' (TEST)' else '' end, pay.id);
    perform public._notify(pay.payer_id, 'payment_succeeded', 'Registration fee received',
      'Your vehicle is now under admin review.', jsonb_build_object('vehicle_id', pay.vehicle_id));
    perform public._notify_admins((select campus_id from public.profiles where id = pay.payer_id), 'vehicle_review',
      'Vehicle awaiting review', coalesce(v_vehicle.plate_number, '') || ' is ready for review', jsonb_build_object('vehicle_id', pay.vehicle_id));

  elsif pay.purpose = 'ride_contribution' then
    select * into t from public.ride_passengers where id = pay.ride_passenger_id;
    v_comm_amt := round(pay.amount * t.commission_rate / 100, 2);
    insert into public.commissions(ride_passenger_id, ride_id, provider_id, payment_id, gross_amount, rate,
                                   commission_amount, collection, status, settled_at)
    values (t.id, t.ride_id, pay.payee_id, pay.id, pay.amount, t.commission_rate, v_comm_amt, 'digital_deducted', 'settled', now())
    returning id into v_comm;
    perform public._ledger(pay.payee_id, 'provider_wallet', pay.amount - v_comm_amt, 'ride_earning_digital',
      'Net ride contribution' || case when pay.is_test then ' (TEST)' else '' end, pay.id, v_comm, t.id);
    perform public._ledger(pay.payee_id, 'platform_commission', v_comm_amt, 'commission_digital',
      'Commission deducted from digital contribution', pay.id, v_comm, t.id);
    perform public._notify(pay.payee_id, 'payment_received', 'Contribution received',
      'Rs. ' || (pay.amount - v_comm_amt) || ' was added to your wallet.', jsonb_build_object('payment_id', pay.id));

  elsif pay.purpose = 'commission_settlement' then
    for c in select cm.* from public.commissions cm
             join public.commission_settlement_items i on i.commission_id = cm.id
             where i.payment_id = pay.id for update of cm loop
      if c.status not in ('outstanding', 'disputed') then continue; end if;
      update public.commissions set status = 'settled', settled_at = now(), settlement_payment_id = pay.id where id = c.id;
      perform public._ledger(c.provider_id, 'provider_commission_payable', -c.commission_amount, 'commission_settlement',
        'Commission settled (' || pay.method || ')', pay.id, c.id);
      perform public._ledger(c.provider_id, 'platform_commission', c.commission_amount, 'commission_settlement',
        'Cash commission collected', pay.id, c.id);
    end loop;
    perform public._refresh_provider_status(pay.payer_id);
    perform public._notify(pay.payer_id, 'commission_settled', 'Commission settled', 'Thank you — your dues were updated.');
  end if;
  perform public._audit('payment_succeeded', 'payment', pay.id::text,
    jsonb_build_object('purpose', pay.purpose, 'amount', pay.amount, 'method', pay.method, 'is_test', pay.is_test));
end $$;

-- Called only by the server after verifying a signed gateway webhook.
create or replace function public.confirm_gateway_payment(p_payment_id uuid, p_provider text, p_provider_ref text,
  p_amount numeric, p_payload jsonb default '{}'::jsonb)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare pay public.payments;
begin
  select * into pay from public.payments where id = p_payment_id for update;
  if pay.id is null then raise exception 'Unknown payment'; end if;
  if pay.provider <> p_provider then raise exception 'Provider mismatch'; end if;
  if pay.status = 'succeeded' then
    if pay.provider_ref = p_provider_ref then return 'already_succeeded'; end if;
    raise exception 'Payment already settled with a different reference';
  end if;
  if pay.status <> 'initiated' then raise exception 'Payment is %', pay.status; end if;
  if round(p_amount, 2) <> pay.amount then
    update public.payments set status = 'failed', failure_reason = 'Amount mismatch', provider_payload = p_payload where id = pay.id;
    return 'amount_mismatch';
  end if;
  update public.payments set provider_ref = p_provider_ref, provider_payload = p_payload where id = pay.id;
  perform public._apply_payment_success(pay.id);
  return 'succeeded';
end $$;

create or replace function public.fail_gateway_payment(p_payment_id uuid, p_provider text, p_reason text, p_payload jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.payments set status = 'failed', failure_reason = left(p_reason, 300), provider_payload = p_payload
    where id = p_payment_id and provider = p_provider and status = 'initiated';
  update public.vehicle_registration_payments set status = 'failed'
    where payment_id = p_payment_id and status = 'initiated';
end $$;

-- Admin verifies a manual receipt (bank transfer / cash at office).
create or replace function public.admin_verify_payment(p_payment_id uuid, p_approve boolean, p_notes text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare pay public.payments;
begin
  select * into pay from public.payments where id = p_payment_id for update;
  if pay.id is null then raise exception 'Payment not found'; end if;
  perform public._require_admin_for_profile(pay.payer_id);
  if pay.status <> 'pending_verification' then raise exception 'Payment is not awaiting verification'; end if;
  if p_approve then
    perform public._apply_payment_success(pay.id);
  else
    if coalesce(trim(p_notes), '') = '' then raise exception 'A reason is required'; end if;
    update public.payments set status = 'failed', failure_reason = p_notes, verified_by = auth.uid(), verified_at = now() where id = pay.id;
    update public.vehicle_registration_payments set status = 'failed' where payment_id = pay.id;
    perform public._notify(pay.payer_id, 'payment_rejected', 'Payment could not be verified', p_notes);
  end if;
  perform public._audit(case when p_approve then 'payment_verified' else 'payment_rejected' end, 'payment', pay.id::text,
                        jsonb_build_object('notes', p_notes));
end $$;

-- Admin records a verified offline settlement of specific commissions.
create or replace function public.admin_record_commission_settlement(p_provider_id uuid, p_commission_ids uuid[],
  p_method public.payment_method, p_reference text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_total numeric; v_count int; v_id uuid;
begin
  perform public._require_admin_for_profile(p_provider_id);
  if p_method not in ('cash', 'bank_transfer') then raise exception 'Use cash or bank transfer'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'A receipt/reference is required'; end if;
  select count(*), sum(commission_amount) into v_count, v_total from public.commissions
    where id = any(p_commission_ids) and provider_id = p_provider_id and status in ('outstanding', 'disputed');
  if v_count = 0 or v_count <> cardinality(p_commission_ids) then raise exception 'Invalid commission selection'; end if;
  insert into public.payments(payer_id, purpose, amount, method, provider, status, idempotency_key, provider_ref)
  values (p_provider_id, 'commission_settlement', v_total, p_method, 'manual', 'pending_verification',
          'comm-admin:' || gen_random_uuid(), trim(p_reference))
  returning id into v_id;
  insert into public.commission_settlement_items(payment_id, commission_id) select v_id, unnest(p_commission_ids);
  perform public._apply_payment_success(v_id);
  return v_id;
end $$;

create or replace function public.settle_commissions_from_wallet(p_commission_ids uuid[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_total numeric; v_count int; v_balance numeric; c record;
begin
  select balance into v_balance from public.wallets where profile_id = auth.uid() for update;
  select count(*), sum(commission_amount) into v_count, v_total from public.commissions
    where id = any(p_commission_ids) and provider_id = auth.uid() and status = 'outstanding';
  if v_count = 0 or v_count <> cardinality(p_commission_ids) then raise exception 'Select outstanding commissions only'; end if;
  if coalesce(v_balance, 0) - coalesce((select sum(amount) from public.payout_requests
                                         where provider_id = auth.uid() and status = 'requested'), 0) < v_total then
    raise exception 'Insufficient wallet balance';
  end if;
  for c in select * from public.commissions where id = any(p_commission_ids) for update loop
    update public.commissions set status = 'settled', settled_at = now(), settlement_note = 'wallet' where id = c.id;
    perform public._ledger(c.provider_id, 'provider_wallet', -c.commission_amount, 'commission_settlement_wallet',
      'Commission paid from wallet', null, c.id);
    perform public._ledger(c.provider_id, 'provider_commission_payable', -c.commission_amount, 'commission_settlement',
      'Commission settled from wallet', null, c.id);
    perform public._ledger(c.provider_id, 'platform_commission', c.commission_amount, 'commission_settlement',
      'Cash commission collected via wallet', null, c.id);
  end loop;
  perform public._refresh_provider_status(auth.uid());
end $$;

create or replace function public.admin_refund_payment(p_payment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare pay public.payments; c public.commissions;
begin
  perform public._require_super_admin();
  select * into pay from public.payments where id = p_payment_id for update;
  if pay.id is null or pay.status <> 'succeeded' or pay.purpose <> 'ride_contribution' or pay.method <> 'digital' then
    raise exception 'Only successful digital ride contributions can be refunded here';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  select * into c from public.commissions where payment_id = pay.id for update;
  update public.payments set status = 'refunded', failure_reason = p_reason where id = pay.id;
  update public.commissions set status = 'waived', settlement_note = 'Refunded: ' || p_reason where id = c.id;
  perform public._ledger(pay.payee_id, 'provider_wallet', -(pay.amount - c.commission_amount), 'refund',
    'Refund of passenger contribution', pay.id, c.id, pay.ride_passenger_id);
  perform public._ledger(pay.payee_id, 'platform_commission', -c.commission_amount, 'refund',
    'Commission reversed on refund', pay.id, c.id, pay.ride_passenger_id);
  perform public._audit('payment_refunded', 'payment', pay.id::text, jsonb_build_object('reason', p_reason));
  perform public._notify(pay.payer_id, 'refund', 'Refund issued', 'Rs. ' || pay.amount || ' was refunded: ' || p_reason);
  perform public._notify(pay.payee_id, 'refund', 'Contribution refunded', 'A passenger contribution was refunded: ' || p_reason);
end $$;

-- ---------- Disputes, overdue enforcement ----------------------------
create or replace function public._refresh_provider_status(p_provider uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = p_provider for update;
  if p.provider_status not in ('suspended_dues', 'inactive') then return; end if;
  if exists (select 1 from public.commissions where provider_id = p.id and status = 'outstanding'
             and due_at + make_interval(days => public.setting_num('commission.grace_days')::int) < now()) then
    return;
  end if;
  if p.account_status = 'active' and exists (select 1 from public.vehicles where owner_id = p.id and status = 'approved') then
    update public.profiles set provider_status = 'active', suspension_reason = null where id = p.id;
    if p.provider_status = 'suspended_dues' then
      perform public._audit('provider_reactivated', 'profile', p.id::text);
      perform public._notify(p.id, 'provider_status', 'Ride publishing restored', 'Your dues are clear. You can offer rides again.');
    end if;
  elsif p.provider_status = 'suspended_dues' then
    update public.profiles set provider_status = 'inactive', suspension_reason = null where id = p.id;
  end if;
end $$;

create or replace function public.open_commission_dispute(p_commission_id uuid, p_reason text, p_evidence_path text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.commissions; v_id uuid;
begin
  select * into c from public.commissions where id = p_commission_id for update;
  if c.id is null or c.provider_id <> auth.uid() then raise exception 'Commission not found'; end if;
  if c.status <> 'outstanding' then raise exception 'Only outstanding commissions can be disputed'; end if;
  if p_evidence_path is not null and p_evidence_path not like auth.uid()::text || '/%' then raise exception 'Invalid evidence file'; end if;
  insert into public.commission_disputes(commission_id, provider_id, reason, evidence_path)
  values (c.id, c.provider_id, trim(p_reason), p_evidence_path) returning id into v_id;
  update public.commissions set status = 'disputed' where id = c.id;
  perform public._refresh_provider_status(c.provider_id);
  perform public._notify_admins((select campus_id from public.profiles where id = c.provider_id), 'commission_dispute',
    'Commission dispute opened', 'A ride provider disputed a commission of Rs. ' || c.commission_amount, jsonb_build_object('dispute_id', v_id));
  return v_id;
end $$;

create or replace function public.admin_resolve_dispute(p_dispute_id uuid, p_uphold boolean, p_notes text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare d public.commission_disputes; c public.commissions;
begin
  select * into d from public.commission_disputes where id = p_dispute_id for update;
  if d.id is null then raise exception 'Dispute not found'; end if;
  perform public._require_admin_for_profile(d.provider_id);
  if d.status <> 'open' then raise exception 'Dispute already resolved'; end if;
  if coalesce(trim(p_notes), '') = '' then raise exception 'Resolution notes are required'; end if;
  select * into c from public.commissions where id = d.commission_id for update;
  update public.commission_disputes set status = case when p_uphold then 'upheld'::public.dispute_status else 'rejected' end,
    resolution_notes = p_notes, reviewed_by = auth.uid(), resolved_at = now() where id = d.id;
  if p_uphold then
    update public.commissions set status = 'waived', settlement_note = 'Dispute upheld: ' || p_notes where id = c.id;
    perform public._ledger(c.provider_id, 'provider_commission_payable', -c.commission_amount, 'commission_waived',
      'Commission waived after dispute', null, c.id);
  else
    -- Restore as outstanding with a fresh due date; history is preserved.
    update public.commissions set status = 'outstanding',
      due_at = greatest(due_at, now() + make_interval(days => public.setting_num('commission.due_days')::int))
      where id = c.id;
  end if;
  perform public._refresh_provider_status(c.provider_id);
  perform public._audit(case when p_uphold then 'dispute_upheld' else 'dispute_rejected' end, 'commission_dispute', d.id::text,
                        jsonb_build_object('notes', p_notes));
  perform public._notify(d.provider_id, 'dispute_result', case when p_uphold then 'Dispute upheld' else 'Dispute rejected' end, p_notes);
end $$;

create or replace function public.enforce_commission_rules()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_rem int := 0; v_susp int := 0; v_react int := 0; c record; p record;
  v_grace interval := make_interval(days => public.setting_num('commission.grace_days')::int);
begin
  if not public.is_privileged_context() and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  for c in select * from public.commissions
           where status = 'outstanding' and reminded_at is null
             and due_at - make_interval(days => public.setting_num('commission.reminder_days_before')::int) <= now() loop
    perform public._notify(c.provider_id, 'commission_reminder', 'Commission payment reminder',
      'Rs. ' || c.commission_amount || ' platform commission is due on ' ||
      to_char(c.due_at at time zone 'Asia/Karachi', 'DD Mon YYYY') || '.', jsonb_build_object('commission_id', c.id));
    update public.commissions set reminded_at = now() where id = c.id;
    v_rem := v_rem + 1;
  end loop;

  if (public.setting_value('commission.auto_suspend'))::boolean then
    for p in select distinct pr.id from public.profiles pr
             join public.commissions cm on cm.provider_id = pr.id
             where pr.provider_status = 'active' and cm.status = 'outstanding' and cm.due_at + v_grace < now() loop
      update public.profiles set provider_status = 'suspended_dues',
        suspension_reason = 'Overdue platform commission' where id = p.id;
      perform public._audit('provider_suspended_dues', 'profile', p.id::text);
      perform public._notify(p.id, 'provider_status', 'Ride publishing suspended',
        'Your platform commission is overdue. Settle it or open a dispute to restore ride publishing.');
      v_susp := v_susp + 1;
    end loop;
  end if;

  for p in select id from public.profiles where provider_status = 'suspended_dues' loop
    perform public._refresh_provider_status(p.id);
    if (select provider_status from public.profiles where id = p.id) <> 'suspended_dues' then v_react := v_react + 1; end if;
  end loop;
  return jsonb_build_object('reminders', v_rem, 'suspended', v_susp, 'reactivated', v_react);
end $$;

-- ---------- Payouts --------------------------------------------------
create or replace function public.request_payout(p_amount numeric, p_destination text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_bal numeric; v_id uuid;
begin
  select balance into v_bal from public.wallets where profile_id = auth.uid() for update;
  if p_amount is null or p_amount < 100 then raise exception 'Minimum payout is Rs. 100'; end if;
  if coalesce(v_bal, 0) < p_amount then raise exception 'Insufficient wallet balance'; end if;
  begin
    insert into public.payout_requests(provider_id, amount, destination) values (auth.uid(), round(p_amount, 2), trim(p_destination))
    returning id into v_id;
  exception when unique_violation then raise exception 'You already have a payout request in progress';
  end;
  perform public._notify_admins((select campus_id from public.profiles where id = auth.uid()), 'payout_request',
    'Payout requested', 'Rs. ' || p_amount || ' payout requested', jsonb_build_object('payout_id', v_id));
  return v_id;
end $$;

create or replace function public.admin_process_payout(p_payout_id uuid, p_paid boolean, p_reference text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.payout_requests; v_bal numeric;
begin
  select * into r from public.payout_requests where id = p_payout_id for update;
  if r.id is null then raise exception 'Payout not found'; end if;
  perform public._require_admin_for_profile(r.provider_id);
  if r.status <> 'requested' then raise exception 'Payout already processed'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Reference is required'; end if;
  if p_paid then
    select balance into v_bal from public.wallets where profile_id = r.provider_id for update;
    if v_bal < r.amount then raise exception 'Provider wallet balance is insufficient'; end if;
    perform public._ledger(r.provider_id, 'provider_wallet', -r.amount, 'payout', 'Payout to ' || r.destination);
  end if;
  update public.payout_requests set status = case when p_paid then 'paid'::public.payout_status else 'rejected' end,
    reference = p_reference, processed_by = auth.uid(), processed_at = now() where id = r.id;
  perform public._audit(case when p_paid then 'payout_paid' else 'payout_rejected' end, 'payout', r.id::text,
                        jsonb_build_object('reference', p_reference));
  perform public._notify(r.provider_id, 'payout', case when p_paid then 'Payout sent' else 'Payout rejected' end, p_reference);
end $$;

-- ---------- Ratings, safety, messaging -------------------------------
create or replace function public.submit_rating(p_trip_id uuid, p_score smallint, p_comment text default null,
  p_safety_compliant boolean default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.ride_passengers; rd public.rides; v_ratee uuid;
begin
  select * into t from public.ride_passengers where id = p_trip_id;
  select * into rd from public.rides where id = t.ride_id;
  if t.id is null then raise exception 'Trip not found'; end if;
  if t.status <> 'completed' then raise exception 'You can rate only completed trips'; end if;
  if auth.uid() = t.passenger_id then v_ratee := rd.provider_id;
  elsif auth.uid() = rd.provider_id then v_ratee := t.passenger_id;
  else raise exception 'Trip not found'; end if;
  if p_score not between 1 and 5 then raise exception 'Score must be 1–5'; end if;
  begin
    insert into public.ratings(ride_id, ride_passenger_id, rater_id, ratee_id, score, comment, safety_compliant)
    values (rd.id, t.id, auth.uid(), v_ratee, p_score, nullif(trim(p_comment), ''), p_safety_compliant);
  exception when unique_violation then raise exception 'You already rated this trip';
  end;
  update public.profiles set
    rating_avg = (select round(avg(score)::numeric, 2) from public.ratings where ratee_id = v_ratee),
    rating_count = (select count(*) from public.ratings where ratee_id = v_ratee)
  where id = v_ratee;
end $$;

create or replace function public.raise_sos(p_ride_id uuid default null, p_lat float8 default null, p_lng float8 default null,
  p_message text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Not signed in'; end if;
  if p_ride_id is not null and not public.is_ride_participant(p_ride_id) then raise exception 'Ride not found'; end if;
  insert into public.sos_alerts(ride_id, raised_by, lat, lng, message)
  values (p_ride_id, p.id, p_lat, p_lng, left(p_message, 500)) returning id into v_id;
  perform public._notify_admins(p.campus_id, 'sos', 'EMERGENCY SOS',
    p.full_name || ' raised an SOS alert' || coalesce(' — ' || p_message, ''),
    jsonb_build_object('sos_id', v_id, 'ride_id', p_ride_id, 'lat', p_lat, 'lng', p_lng));
  perform public._audit('sos_raised', 'sos_alert', v_id::text);
  return v_id;
end $$;

create or replace function public.admin_update_sos(p_sos_id uuid, p_status public.sos_status)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.sos_alerts;
begin
  select * into s from public.sos_alerts where id = p_sos_id for update;
  if s.id is null then raise exception 'Alert not found'; end if;
  perform public._require_admin_for_profile(s.raised_by);
  update public.sos_alerts set status = p_status, handled_by = auth.uid(), handled_at = now() where id = s.id;
  perform public._audit('sos_' || p_status::text, 'sos_alert', s.id::text);
  perform public._notify(s.raised_by, 'sos_update', 'Emergency alert ' || p_status::text,
    'University safety team has ' || p_status::text || ' your alert.');
end $$;

create or replace function public.admin_update_complaint(p_complaint_id uuid, p_status public.complaint_status, p_resolution text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.complaints;
begin
  select * into c from public.complaints where id = p_complaint_id for update;
  if c.id is null then raise exception 'Complaint not found'; end if;
  perform public._require_admin_for_profile(c.reporter_id);
  if p_status in ('resolved', 'dismissed') and coalesce(trim(p_resolution), '') = '' then
    raise exception 'A resolution note is required';
  end if;
  update public.complaints set status = p_status, resolution = coalesce(p_resolution, resolution), assigned_to = auth.uid() where id = c.id;
  perform public._audit('complaint_' || p_status::text, 'complaint', c.id::text, jsonb_build_object('resolution', p_resolution));
  perform public._notify(c.reporter_id, 'complaint_update', 'Complaint ' || replace(p_status::text, '_', ' '),
    coalesce(p_resolution, 'Your complaint is being reviewed.'));
end $$;

create or replace function public.is_ride_provider(p_ride_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.rides where id = p_ride_id and provider_id = auth.uid());
$$;

-- Provider or a passenger with a confirmed/active seat.
create or replace function public.is_ride_participant(p_ride_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_ride_provider(p_ride_id)
      or exists (select 1 from public.ride_passengers where ride_id = p_ride_id and passenger_id = auth.uid()
                 and status in ('confirmed', 'picked_up', 'completed'));
$$;

create or replace function public.has_requested_ride(p_ride_id uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.ride_requests where ride_id = p_ride_id and passenger_id = auth.uid());
$$;

create or replace function public.can_message(p_ride_id uuid, p_recipient uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.rides r join public.ride_passengers t on t.ride_id = r.id
    where r.id = p_ride_id and r.status in ('scheduled', 'in_progress')
      and t.status in ('confirmed', 'picked_up')
      and ((r.provider_id = auth.uid() and t.passenger_id = p_recipient)
        or (t.passenger_id = auth.uid() and r.provider_id = p_recipient)))
  and not public.is_blocked_between(auth.uid(), p_recipient);
$$;

-- ---------- Read models (safe projections) ---------------------------
create or replace function public.mask_plate(p text) returns text
language sql immutable as $$
  select case when length(p) <= 3 then '***' else left(p, 2) || repeat('*', greatest(length(p) - 4, 1)) || right(p, 2) end;
$$;

create or replace function public.search_rides(
  p_pickup_lat float8 default null, p_pickup_lng float8 default null,
  p_dest_lat float8 default null, p_dest_lng float8 default null,
  p_date date default null, p_time_from time default null, p_time_to time default null,
  p_category text default null, p_min_seats integer default 1, p_max_contribution numeric default null,
  p_campus_id uuid default null, p_radius_km numeric default 3, p_limit integer default 50)
returns table(
  ride_id uuid, departure_at timestamptz, origin_name text, destination_name text, pickup_point_name text,
  origin_lat float8, origin_lng float8, destination_lat float8, destination_lng float8,
  distance_km numeric, seats_available smallint, per_seat_contribution numeric, commission_rate numeric,
  helmet_available boolean, notes text, campus_id uuid, provider_id uuid, provider_name text,
  provider_category public.user_category, provider_verified boolean, provider_rating numeric, provider_rating_count integer,
  provider_avatar_path text, vehicle_category text, vehicle_make text, vehicle_model text, vehicle_color text,
  plate_masked text, match_type text, match_km numeric, stops jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  with base as (
    select r.*, p.full_name, p.user_category, p.verification_status, p.rating_avg, p.rating_count, p.avatar_path,
           v.category_code, v.make, v.model, v.color, v.plate_normalized,
           coalesce((select jsonb_agg(jsonb_build_object('seq', s.seq, 'name', s.name, 'lat', s.lat, 'lng', s.lng) order by s.seq)
                     from public.ride_stops s where s.ride_id = r.id), '[]'::jsonb) as stops_json
    from public.rides r
    join public.profiles p on p.id = r.provider_id
    join public.vehicles v on v.id = r.vehicle_id
    where r.status = 'scheduled' and r.departure_at > now()
      and r.seats_available >= greatest(coalesce(p_min_seats, 1), 1)
      and p.account_status = 'active' and p.provider_status = 'active' and v.status = 'approved'
      and r.provider_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
      and not public.is_blocked_between(auth.uid(), r.provider_id)
      and (p_campus_id is null or r.campus_id = p_campus_id)
      and (p_category is null or v.category_code = p_category)
      and (p_max_contribution is null or r.per_seat_contribution <= p_max_contribution)
      and (p_date is null or (r.departure_at at time zone 'Asia/Karachi')::date = p_date)
      and (p_time_from is null or (r.departure_at at time zone 'Asia/Karachi')::time >= p_time_from)
      and (p_time_to is null or (r.departure_at at time zone 'Asia/Karachi')::time <= p_time_to)
  ), pts as (
    -- route polyline as ordered points: origin, stops..., destination
    select b.id, array_agg(x.lat order by x.ord) as lats, array_agg(x.lng order by x.ord) as lngs
    from base b, lateral (
      select 0 as ord, b.origin_lat as lat, b.origin_lng as lng
      union all select s.seq, s.lat, s.lng from public.ride_stops s where s.ride_id = b.id
      union all select 100, b.destination_lat, b.destination_lng) x
    group by b.id
  ), scored as (
    select b.*,
      case when p_dest_lat is null then null
           else public.haversine_km(b.destination_lat, b.destination_lng, p_dest_lat, p_dest_lng) end as dest_km,
      case when p_dest_lat is null then null else (
        select min(public.point_segment_km(p_dest_lat, p_dest_lng, pts.lats[i], pts.lngs[i], pts.lats[i+1], pts.lngs[i+1]))
        from generate_series(1, array_length(pts.lats, 1) - 1) i) end as dest_route_km,
      case when p_pickup_lat is null then null else (
        select min(public.point_segment_km(p_pickup_lat, p_pickup_lng, pts.lats[i], pts.lngs[i], pts.lats[i+1], pts.lngs[i+1]))
        from generate_series(1, array_length(pts.lats, 1) - 1) i) end as pickup_route_km
    from base b join pts on pts.id = b.id
  )
  select s.id, s.departure_at, s.origin_name, s.destination_name, s.pickup_point_name,
    s.origin_lat, s.origin_lng, s.destination_lat, s.destination_lng,
    s.distance_km, s.seats_available, s.per_seat_contribution, s.commission_rate, s.helmet_available, s.notes, s.campus_id,
    s.provider_id, s.full_name, s.user_category, s.verification_status = 'verified', s.rating_avg, s.rating_count, s.avatar_path,
    s.category_code, s.make, s.model, s.color, public.mask_plate(s.plate_normalized),
    case when s.dest_km is null then 'any'
         when s.dest_km <= p_radius_km then 'exact'
         else 'intermediate' end,
    round(coalesce(s.dest_km, 0)::numeric, 2), s.stops_json
  from scored s
  where (s.dest_km is null or s.dest_km <= p_radius_km or s.dest_route_km <= p_radius_km)
    and (s.pickup_route_km is null or s.pickup_route_km <= p_radius_km * 2)
  order by case when s.dest_km is not null and s.dest_km <= p_radius_km then 0 else 1 end,
           s.departure_at
  limit least(greatest(coalesce(p_limit, 50), 1), 100);
$$;

create or replace function public.get_ride_detail(p_ride_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare rd public.rides; p public.profiles; v public.vehicles; v_show_plate boolean; v_req jsonb; v_trip jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into rd from public.rides where id = p_ride_id;
  if rd.id is null then raise exception 'Ride not found'; end if;
  select * into p from public.profiles where id = rd.provider_id;
  select * into v from public.vehicles where id = rd.vehicle_id;
  if public.is_blocked_between(auth.uid(), rd.provider_id) then raise exception 'Ride not found'; end if;
  if rd.status <> 'scheduled' and not public.is_ride_participant(rd.id) and not public.has_requested_ride(rd.id) and not public.is_admin() then
    raise exception 'Ride not found';
  end if;
  v_show_plate := public.is_ride_participant(rd.id) or public.is_admin();
  select to_jsonb(x) into v_req from (
    select id, status, seats, quoted_contribution, quoted_commission, payment_method, pickup_name, dropoff_name, created_at
    from public.ride_requests where ride_id = rd.id and passenger_id = auth.uid() order by created_at desc limit 1) x;
  select to_jsonb(x) into v_trip from (
    select t.id, t.status, t.contribution_amount, t.payment_method, t.seats, o.start_otp, o.end_otp,
      (select status from public.payments where ride_passenger_id = t.id and purpose = 'ride_contribution'
       order by created_at desc limit 1) as payment_status,
      exists (select 1 from public.ratings where ride_passenger_id = t.id and rater_id = auth.uid()) as rated
    from public.ride_passengers t left join public.ride_otps o on o.ride_passenger_id = t.id
    where t.ride_id = rd.id and t.passenger_id = auth.uid() order by t.created_at desc limit 1) x;
  return jsonb_build_object(
    'ride', to_jsonb(rd) - 'route_geojson',
    'stops', coalesce((select jsonb_agg(to_jsonb(s) order by s.seq) from public.ride_stops s where s.ride_id = rd.id), '[]'::jsonb),
    'provider', jsonb_build_object('id', p.id, 'full_name', p.full_name, 'user_category', p.user_category,
      'verified', p.verification_status = 'verified', 'rating_avg', p.rating_avg, 'rating_count', p.rating_count,
      'avatar_path', p.avatar_path, 'phone', case when public.is_ride_participant(rd.id) then p.phone end),
    'vehicle', jsonb_build_object('category', v.category_code, 'make', v.make, 'model', v.model, 'color', v.color,
      'model_year', v.model_year, 'plate', case when v_show_plate then v.plate_number else public.mask_plate(v.plate_normalized) end,
      'photo_path', v.photo_path),
    'my_request', v_req, 'my_trip', v_trip,
    'is_provider', rd.provider_id = auth.uid());
end $$;

create or replace function public.get_ride_requests_for_provider(p_ride_id uuid)
returns table(request_id uuid, status public.request_status, seats smallint, pickup_name text, dropoff_name text,
  segment_km numeric, quoted_contribution numeric, quoted_commission numeric, payment_method public.payment_method,
  message text, created_at timestamptz, passenger_id uuid, passenger_name text, passenger_category public.user_category,
  passenger_verified boolean, passenger_rating numeric, passenger_rating_count integer, passenger_avatar_path text,
  passenger_phone text, trip_id uuid, trip_status public.trip_status, trip_payment_status public.payment_status)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_ride_provider(p_ride_id) then raise exception 'Ride not found'; end if;
  return query
  select rq.id, rq.status, rq.seats, rq.pickup_name, rq.dropoff_name, rq.segment_km, rq.quoted_contribution, rq.quoted_commission,
    rq.payment_method, rq.message, rq.created_at, p.id, p.full_name, p.user_category, p.verification_status = 'verified',
    p.rating_avg, p.rating_count, p.avatar_path,
    case when rq.status = 'accepted' then p.phone end, t.id, t.status,
    (select pay.status from public.payments pay where pay.ride_passenger_id = t.id and pay.purpose = 'ride_contribution'
     order by pay.created_at desc limit 1)
  from public.ride_requests rq
  join public.profiles p on p.id = rq.passenger_id
  left join public.ride_passengers t on t.request_id = rq.id
  where rq.ride_id = p_ride_id
  order by rq.created_at;
end $$;

create or replace function public.get_my_bookings()
returns table(request_id uuid, request_status public.request_status, seats smallint, quoted_contribution numeric,
  payment_method public.payment_method, pickup_name text, dropoff_name text, requested_at timestamptz,
  ride_id uuid, ride_status public.ride_status, departure_at timestamptz, origin_name text, destination_name text,
  pickup_point_name text, provider_name text, provider_rating numeric, vehicle text, trip_id uuid, trip_status public.trip_status)
language sql stable security definer set search_path = public, pg_temp as $$
  select rq.id, rq.status, rq.seats, rq.quoted_contribution, rq.payment_method, rq.pickup_name, rq.dropoff_name, rq.created_at,
    r.id, r.status, r.departure_at, r.origin_name, r.destination_name, r.pickup_point_name,
    p.full_name, p.rating_avg, v.make || ' ' || v.model || ' (' || v.color || ')', t.id, t.status
  from public.ride_requests rq
  join public.rides r on r.id = rq.ride_id
  join public.profiles p on p.id = r.provider_id
  join public.vehicles v on v.id = r.vehicle_id
  left join public.ride_passengers t on t.request_id = rq.id
  where rq.passenger_id = auth.uid()
  order by r.departure_at desc;
$$;

create or replace function public.provider_dashboard_stats()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'vehicles_approved', (select count(*) from public.vehicles where owner_id = auth.uid() and status = 'approved'),
    'vehicles_pending', (select count(*) from public.vehicles where owner_id = auth.uid() and status in ('draft', 'payment_pending', 'under_review')),
    'rides_active', (select count(*) from public.rides where provider_id = auth.uid() and status in ('scheduled', 'in_progress')),
    'rides_completed', (select count(*) from public.rides where provider_id = auth.uid() and status = 'completed'),
    'pending_requests', (select count(*) from public.ride_requests rq join public.rides r on r.id = rq.ride_id
                         where r.provider_id = auth.uid() and rq.status = 'pending'),
    'gross_contributions', coalesce((select sum(amount) from public.payments where payee_id = auth.uid()
                         and purpose = 'ride_contribution' and status = 'succeeded'), 0),
    'cash_collected', coalesce((select sum(amount) from public.payments where payee_id = auth.uid()
                         and purpose = 'ride_contribution' and status = 'succeeded' and method = 'cash'), 0),
    'digital_received', coalesce((select sum(amount) from public.payments where payee_id = auth.uid()
                         and purpose = 'ride_contribution' and status = 'succeeded' and method = 'digital'), 0),
    'refunded', coalesce((select sum(amount) from public.payments where payee_id = auth.uid()
                         and purpose = 'ride_contribution' and status = 'refunded'), 0),
    'commission_total', coalesce((select sum(commission_amount) from public.commissions where provider_id = auth.uid()
                         and status <> 'waived'), 0),
    'commission_outstanding', coalesce((select sum(commission_amount) from public.commissions where provider_id = auth.uid()
                         and status in ('outstanding', 'disputed')), 0),
    'commission_settled', coalesce((select sum(commission_amount) from public.commissions where provider_id = auth.uid()
                         and status = 'settled'), 0),
    'commission_overdue', coalesce((select sum(commission_amount) from public.commissions where provider_id = auth.uid()
                         and status = 'outstanding' and due_at < now()), 0),
    'wallet_balance', coalesce((select balance from public.wallets where profile_id = auth.uid()), 0),
    'rating_avg', (select rating_avg from public.profiles where id = auth.uid()),
    'rating_count', (select rating_count from public.profiles where id = auth.uid()));
$$;

-- ---------- Admin analytics ------------------------------------------
create or replace function public.admin_overview_stats(p_campus_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'Admin only' using errcode = '42501'; end if;
  if p_campus_id is null and not public.is_super_admin() then
    raise exception 'Campus admins must choose their campus' using errcode = '42501';
  end if;
  if p_campus_id is not null and not public.admin_can_access_campus(p_campus_id) then
    raise exception 'Not authorised for this campus' using errcode = '42501';
  end if;
  return (
    with pr as (select * from public.profiles where p_campus_id is null or campus_id = p_campus_id),
         rd as (select * from public.rides where p_campus_id is null or campus_id = p_campus_id),
         vh as (select v.* from public.vehicles v join pr on pr.id = v.owner_id),
         pay as (select pm.* from public.payments pm join pr on pr.id = pm.payer_id where pm.status = 'succeeded'),
         cm as (select c.* from public.commissions c join rd on rd.id = c.ride_id)
    select jsonb_build_object(
      'total_users', (select count(*) from pr),
      'students', (select count(*) from pr where user_category = 'student'),
      'staff', (select count(*) from pr where user_category = 'staff'),
      'verified_users', (select count(*) from pr where verification_status = 'verified'),
      'pending_verification', (select count(*) from pr where verification_status = 'pending'),
      'suspended_accounts', (select count(*) from pr where account_status = 'suspended'),
      'duplicate_flags', (select count(*) from pr where duplicate_flag),
      'bikes', (select count(*) from vh where category_code = 'bike' and status = 'approved'),
      'cars', (select count(*) from vh where category_code = 'car' and status = 'approved'),
      'vehicles_under_review', (select count(*) from vh where status = 'under_review'),
      'active_providers', (select count(*) from pr where provider_status = 'active'),
      'active_rides', (select count(*) from rd where status in ('scheduled', 'in_progress')),
      'completed_rides', (select count(*) from rd where status = 'completed'),
      'cancelled_rides', (select count(*) from rd where status = 'cancelled'),
      'total_contributions', coalesce((select sum(amount) from pay where purpose = 'ride_contribution' and not is_test), 0),
      'registration_revenue', coalesce((select sum(amount) from pay where purpose = 'vehicle_registration' and not is_test), 0),
      'platform_commission', coalesce((select sum(commission_amount) from cm where status = 'settled'), 0),
      'outstanding_commission', coalesce((select sum(commission_amount) from cm where status in ('outstanding', 'disputed')), 0),
      'payments_to_verify', (select count(*) from public.payments pm join pr on pr.id = pm.payer_id where pm.status = 'pending_verification'),
      'open_complaints', (select count(*) from public.complaints c join pr on pr.id = c.reporter_id where c.status in ('open', 'in_review')),
      'active_sos', (select count(*) from public.sos_alerts s join pr on pr.id = s.raised_by where s.status <> 'resolved'),
      'test_payments_total', coalesce((select sum(amount) from pay where is_test), 0)));
end $$;

create or replace function public.admin_timeseries(p_days integer default 30, p_campus_id uuid default null)
returns table(day date, rides_created bigint, rides_completed bigint, rides_cancelled bigint, bookings bigint,
              contributions numeric, commission numeric, new_users bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'Admin only' using errcode = '42501'; end if;
  if (p_campus_id is null and not public.is_super_admin()) or (p_campus_id is not null and not public.admin_can_access_campus(p_campus_id)) then
    raise exception 'Not authorised for this campus' using errcode = '42501';
  end if;
  return query
  with days as (select generate_series((now() at time zone 'Asia/Karachi')::date - (least(greatest(p_days, 1), 366) - 1),
                                       (now() at time zone 'Asia/Karachi')::date, interval '1 day')::date as d)
  select d.d,
    (select count(*) from public.rides r where (r.created_at at time zone 'Asia/Karachi')::date = d.d and (p_campus_id is null or r.campus_id = p_campus_id)),
    (select count(*) from public.rides r where (r.completed_at at time zone 'Asia/Karachi')::date = d.d and (p_campus_id is null or r.campus_id = p_campus_id)),
    (select count(*) from public.rides r where (r.cancelled_at at time zone 'Asia/Karachi')::date = d.d and (p_campus_id is null or r.campus_id = p_campus_id)),
    (select count(*) from public.ride_requests q join public.rides r on r.id = q.ride_id
       where (q.created_at at time zone 'Asia/Karachi')::date = d.d and (p_campus_id is null or r.campus_id = p_campus_id)),
    coalesce((select sum(pm.amount) from public.payments pm join public.ride_passengers t on t.id = pm.ride_passenger_id
       join public.rides r on r.id = t.ride_id
       where pm.status = 'succeeded' and not pm.is_test and pm.purpose = 'ride_contribution'
         and (pm.verified_at at time zone 'Asia/Karachi')::date = d.d and (p_campus_id is null or r.campus_id = p_campus_id)), 0),
    coalesce((select sum(c.commission_amount) from public.commissions c join public.rides r on r.id = c.ride_id
       where c.status <> 'waived' and (c.created_at at time zone 'Asia/Karachi')::date = d.d and (p_campus_id is null or r.campus_id = p_campus_id)), 0),
    (select count(*) from public.profiles p where (p.created_at at time zone 'Asia/Karachi')::date = d.d and (p_campus_id is null or p.campus_id = p_campus_id))
  from days d order by d.d;
end $$;

create or replace function public.popular_destinations(p_campus_id uuid default null, p_limit integer default 8)
returns table(destination_name text, rides bigint, avg_contribution numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.destination_name, count(*), round(avg(r.per_seat_contribution), 0)
  from public.rides r
  where r.created_at > now() - interval '90 days' and (p_campus_id is null or r.campus_id = p_campus_id)
    and auth.uid() is not null
  group by r.destination_name order by count(*) desc limit least(greatest(p_limit, 1), 20);
$$;

-- ---------- Regular commute matching ---------------------------------
create or replace function public.commute_suggestions(p_days_ahead integer default 3)
returns table(commute_id uuid, ride_id uuid, departure_at timestamptz, destination_name text, provider_name text,
              per_seat_contribution numeric, seats_available smallint, match_type text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, s.ride_id, s.departure_at, s.destination_name, s.provider_name, s.per_seat_contribution, s.seats_available, s.match_type
  from public.recurring_commutes c
  cross join lateral generate_series(0, least(greatest(p_days_ahead, 0), 7)) as g(n)
  cross join lateral (select ((now() at time zone 'Asia/Karachi')::date + g.n) as d) dd
  cross join lateral public.search_rides(c.pickup_lat, c.pickup_lng, c.destination_lat, c.destination_lng, dd.d,
      (c.preferred_time - make_interval(mins => c.flex_minutes))::time, (c.preferred_time + make_interval(mins => c.flex_minutes))::time,
      c.vehicle_category, 1, null, null, 3, 10) s
  where c.profile_id = auth.uid() and c.is_active
    and extract(isodow from dd.d)::smallint = any(c.days_of_week);
$$;

-- Daily job: notify commuters about matching rides (never books).
create or replace function public._notify_commute_matches()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare c record; s record; v_n int := 0;
begin
  for c in select * from public.recurring_commutes where is_active loop
    for s in select * from public.search_rides(c.pickup_lat, c.pickup_lng, c.destination_lat, c.destination_lng,
          (now() at time zone 'Asia/Karachi')::date + 1,
          (c.preferred_time - make_interval(mins => c.flex_minutes))::time, (c.preferred_time + make_interval(mins => c.flex_minutes))::time,
          c.vehicle_category, 1, null, null, 3, 3) x
        where x.provider_id <> c.profile_id
          and extract(isodow from (x.departure_at at time zone 'Asia/Karachi'))::smallint = any(c.days_of_week) loop
      if not exists (select 1 from public.notifications where user_id = c.profile_id and type = 'commute_match'
                     and data->>'ride_id' = s.ride_id::text) then
        perform public._notify(c.profile_id, 'commute_match', 'A ride matches your commute',
          s.provider_name || ' → ' || s.destination_name || ' at ' || to_char(s.departure_at at time zone 'Asia/Karachi', 'Dy HH24:MI'),
          jsonb_build_object('ride_id', s.ride_id, 'commute_id', c.id));
        v_n := v_n + 1;
      end if;
    end loop;
  end loop;
  return v_n;
end $$;

-- Scheduled maintenance (server cron, service role).
create or replace function public.run_maintenance()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_exp int; v_loc int; v_res jsonb; v_commute int;
begin
  if not public.is_privileged_context() and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.ride_requests rq set status = 'expired'
    from public.rides r
    where r.id = rq.ride_id and rq.status = 'pending'
      and (r.departure_at <= now() or rq.created_at < now() - make_interval(mins => public.setting_num('booking.request_expiry_minutes')::int));
  get diagnostics v_exp = row_count;
  -- Privacy: GPS points are kept only for the configured retention window.
  delete from public.ride_locations where recorded_at < now() - make_interval(days => public.setting_num('location.retention_days')::int);
  get diagnostics v_loc = row_count;
  v_res := public.enforce_commission_rules();
  v_commute := public._notify_commute_matches();
  return v_res || jsonb_build_object('requests_expired', v_exp, 'locations_purged', v_loc, 'commute_notifications', v_commute);
end $$;
