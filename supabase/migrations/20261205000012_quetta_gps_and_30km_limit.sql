-- =====================================================================
-- URS — Quetta Live GPS Tracking, Service Areas & Strict 30 KM Limit
-- Extends existing tables without duplicating existing columns.
-- Enforces maximum ride distance (30 KM default) server-side across
-- ride publishing, instant Ride Now, passenger search, booking, and
-- recurring commute matching.
-- =====================================================================

-- ---------- 1. Service Areas (Initial: Quetta, Balochistan) ----------
create table if not exists public.service_areas (
  id                         uuid primary key default gen_random_uuid(),
  city_name                  text not null check (char_length(trim(city_name)) between 2 and 80),
  province                   text not null check (char_length(trim(province)) between 2 and 80),
  country                    text not null default 'Pakistan' check (char_length(trim(country)) between 2 and 80),
  center_latitude            double precision not null check (center_latitude between -90 and 90),
  center_longitude           double precision not null check (center_longitude between -180 and 180),
  radius_km                  numeric(6,2) not null default 30 check (radius_km between 1 and 150),
  boundary_geojson           jsonb,
  allowed_vehicle_categories text[] not null default array['bike', 'car']::text[],
  maximum_ride_distance_km   numeric(6,2) not null default 30 check (maximum_ride_distance_km between 1 and 150),
  is_active                  boolean not null default true,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);

create unique index if not exists service_areas_city_uq
  on public.service_areas (lower(city_name), lower(province), lower(country));

drop trigger if exists service_areas_updated on public.service_areas;
create trigger service_areas_updated before update on public.service_areas
  for each row execute function public.tg_set_updated_at();

drop trigger if exists service_areas_audit on public.service_areas;
create trigger service_areas_audit after insert or update or delete on public.service_areas
  for each row execute function public.tg_audit_config();

insert into public.service_areas (
  city_name, province, country, center_latitude, center_longitude,
  radius_km, allowed_vehicle_categories, maximum_ride_distance_km, is_active
) values (
  'Quetta', 'Balochistan', 'Pakistan', 30.1798, 66.9750,
  30, array['bike', 'car']::text[], 30, true
)
on conflict (lower(city_name), lower(province), lower(country)) do nothing;

-- ---------- 2. Rides & Ride Locations Extensions ---------------------
alter table public.rides
  add column if not exists route_distance_km numeric(8,2),
  add column if not exists route_geometry jsonb,
  add column if not exists estimated_duration_minutes integer,
  add column if not exists service_area_id uuid references public.service_areas(id);

alter table public.rides drop constraint if exists rides_distance_source_check;
alter table public.rides
  add constraint rides_distance_source_check
  check (distance_source in ('estimated', 'mapbox', 'google', 'osrm'));

update public.rides
set route_distance_km = coalesce(route_distance_km, distance_km),
    service_area_id = coalesce(
      service_area_id,
      (select id from public.service_areas where lower(city_name) = 'quetta' limit 1)
    )
where route_distance_km is null or service_area_id is null;

alter table public.ride_locations
  add column if not exists provider_id uuid references public.profiles(id),
  add column if not exists latitude double precision generated always as (lat) stored,
  add column if not exists longitude double precision generated always as (lng) stored;

update public.ride_locations
set provider_id = coalesce(provider_id, recorded_by)
where provider_id is null;

create or replace function public.tg_ride_locations_sync_provider() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.recorded_by := coalesce(new.recorded_by, new.provider_id, auth.uid());
  new.provider_id := coalesce(new.provider_id, new.recorded_by);
  return new;
end $$;

drop trigger if exists ride_locations_sync_provider on public.ride_locations;
create trigger ride_locations_sync_provider before insert on public.ride_locations
  for each row execute function public.tg_ride_locations_sync_provider();

-- ---------- 3. Distance Validation Logs (Admin Analytics) ------------
create table if not exists public.distance_validation_logs (
  id              bigint generated always as identity primary key,
  user_id         uuid references public.profiles(id) on delete set null,
  action_type     text not null check (action_type in ('publish', 'search', 'booking', 'instant_quote', 'instant_request', 'commute', 'route_check')),
  distance_km     numeric(8,2) not null check (distance_km >= 0),
  max_allowed_km  numeric(6,2) not null check (max_allowed_km > 0),
  allowed         boolean not null,
  reason          text,
  origin_lat      double precision,
  origin_lng      double precision,
  dest_lat        double precision,
  dest_lng        double precision,
  service_area_id uuid references public.service_areas(id),
  created_at      timestamptz not null default now()
);

create index if not exists distance_validation_logs_created_idx
  on public.distance_validation_logs(allowed, created_at desc);

drop trigger if exists distance_validation_logs_immutable on public.distance_validation_logs;
create trigger distance_validation_logs_immutable before update or delete on public.distance_validation_logs
  for each row execute function public.tg_immutable();

-- ---------- 4. Admin Settings for Maximum Ride Distance --------------
insert into public.admin_settings (key, value, description, is_public) values
  ('location.max_ride_distance_km', '30',       'Maximum allowed ride distance in kilometers (Quetta limit = 30 KM)', true),
  ('service_area.default_city',     '"Quetta"', 'Initial active service city', true)
on conflict (key) do nothing;

create or replace function public.admin_update_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old jsonb;
  v_num numeric;
begin
  perform public._require_super_admin();
  select value into v_old from public.admin_settings where key = p_key for update;
  if v_old is null then raise exception 'Unknown setting %', p_key; end if;

  if p_key in ('commission.rate_percent', 'commission.grace_days', 'commission.due_days',
               'commission.reminder_days_before', 'fuel.petrol_price_pkr', 'fuel.road_factor',
               'fuel.max_route_factor', 'booking.max_seats_per_request', 'booking.max_days_ahead',
               'booking.request_expiry_minutes', 'cancellation.provider_cutoff_minutes',
               'cancellation.passenger_cutoff_minutes', 'ride.start_window_minutes',
               'location.retention_days', 'location.max_ride_distance_km', 'safety.max_emergency_contacts') then
    if jsonb_typeof(p_value) <> 'number' then raise exception '% must be a number', p_key; end if;
    v_num := (p_value #>> '{}')::numeric;
    if (p_key = 'commission.rate_percent' and (v_num < 0 or v_num > 30))
       or (p_key = 'fuel.petrol_price_pkr' and (v_num < 50 or v_num > 2000))
       or (p_key = 'fuel.road_factor' and (v_num < 1 or v_num > 2))
       or (p_key = 'fuel.max_route_factor' and (v_num < 1.2 or v_num > 4))
       or (p_key in ('commission.grace_days', 'commission.due_days') and (v_num < 0 or v_num > 90))
       or (p_key = 'commission.reminder_days_before' and (v_num < 0 or v_num > 30))
       or (p_key = 'booking.max_seats_per_request' and (v_num < 1 or v_num > 8))
       or (p_key = 'booking.max_days_ahead' and (v_num < 1 or v_num > 60))
       or (p_key = 'booking.request_expiry_minutes' and (v_num < 5 or v_num > 1440))
       or (p_key like 'cancellation.%' and (v_num < 0 or v_num > 1440))
       or (p_key = 'ride.start_window_minutes' and (v_num < 5 or v_num > 240))
       or (p_key = 'location.retention_days' and (v_num < 1 or v_num > 365))
       or (p_key = 'location.max_ride_distance_km' and (v_num < 1 or v_num > 150))
       or (p_key = 'safety.max_emergency_contacts' and (v_num < 1 or v_num > 10)) then
      raise exception 'Value % is out of the allowed range for %', v_num, p_key;
    end if;
  elsif p_key in ('commission.auto_suspend', 'notifications.push_enabled', 'notifications.email_enabled',
                  'safety.helmet_required', 'safety.seatbelt_required') then
    if jsonb_typeof(p_value) <> 'boolean' then raise exception '% must be true/false', p_key; end if;
  elsif p_key = 'payments.mode' then
    if p_value #>> '{}' not in ('sandbox', 'live') then raise exception 'payments.mode must be sandbox or live'; end if;
  elsif p_key in ('payments.methods', 'app.languages') then
    if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) = 0 then
      raise exception '% must be a non-empty list', p_key;
    end if;
    if p_key = 'payments.methods' and exists (
        select 1 from jsonb_array_elements_text(p_value) m where m not in ('cash', 'digital', 'bank_transfer')) then
      raise exception 'Unknown payment method';
    end if;
    if p_key = 'app.languages' and exists (
        select 1 from jsonb_array_elements_text(p_value) l where l !~ '^[a-z]{2}$') then
      raise exception 'Languages must be ISO 639-1 codes';
    end if;
  else
    if jsonb_typeof(p_value) <> jsonb_typeof(v_old) then raise exception 'Type mismatch for %', p_key; end if;
  end if;

  update public.admin_settings set value = p_value, updated_by = auth.uid(), updated_at = now() where key = p_key;
  if p_key = 'location.max_ride_distance_km' then
    update public.service_areas set maximum_ride_distance_km = (p_value #>> '{}')::numeric, updated_at = now()
    where lower(city_name) = 'quetta';
  end if;
  perform public._audit('setting_updated', 'admin_setting', p_key, jsonb_build_object('old', v_old, 'new', p_value));
end $$;

-- ---------- 5. Service Area & Max Distance Helpers -------------------
create or replace function public.active_max_ride_distance_km(p_service_area_id uuid default null)
returns numeric language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select maximum_ride_distance_km from public.service_areas where id = p_service_area_id and is_active limit 1),
    (select maximum_ride_distance_km from public.service_areas where is_active order by (lower(city_name) = 'quetta') desc, created_at limit 1),
    (select (value #>> '{}')::numeric from public.admin_settings where key = 'location.max_ride_distance_km'),
    30
  );
$$;

create or replace function public.resolve_service_area(p_lat float8, p_lng float8)
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select id
  from public.service_areas
  where is_active
    and public.haversine_km(center_latitude, center_longitude, p_lat, p_lng) <= (radius_km::float8 + 20.0)
  order by public.haversine_km(center_latitude, center_longitude, p_lat, p_lng)
  limit 1;
$$;

create or replace function public._limit_error_message(p_role text, p_max_km numeric)
returns text language sql immutable as $$
  select case
    when p_role = 'provider' then
      case when p_max_km = 30
        then 'Sorry! University Ride Sharing currently supports rides within 30 KM only. Please select a destination within the supported distance.'
        else 'Sorry! University Ride Sharing currently supports rides within ' || trim(to_char(p_max_km, 'FM999990.##')) || ' KM only. Please select a destination within the supported distance.'
      end
    else
      case when p_max_km = 30
        then 'Your selected journey exceeds our 30 KM ride limit. Please choose a closer destination.'
        else 'Your selected journey exceeds our ' || trim(to_char(p_max_km, 'FM999990.##')) || ' KM ride limit. Please choose a closer destination.'
      end
  end;
$$;

create or replace function public._log_distance_check(
  p_action text, p_distance numeric, p_max numeric, p_allowed boolean, p_reason text,
  olat float8, olng float8, dlat float8, dlng float8, p_area uuid
) returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.distance_validation_logs(user_id, action_type, distance_km, max_allowed_km, allowed, reason,
    origin_lat, origin_lng, dest_lat, dest_lng, service_area_id)
  values (auth.uid(), p_action, coalesce(p_distance, 0), p_max, p_allowed, p_reason, olat, olng, dlat, dlng, p_area);
$$;

-- Bounds distance against straight-line haversine AND rejects > max_ride_distance_km.
create or replace function public.bounded_distance_km(olat float8, olng float8, dlat float8, dlng float8, p_claimed numeric)
returns numeric language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_straight numeric := public.haversine_km(olat, olng, dlat, dlng)::numeric;
  v_area uuid := public.resolve_service_area(olat, olng);
  v_max numeric := public.active_max_ride_distance_km(v_area);
  v_dist numeric;
begin
  if v_straight < 0.3 then raise exception 'Origin and destination are too close together'; end if;
  if p_claimed is null then
    v_dist := round(v_straight * public.setting_num('fuel.road_factor'), 2);
  else
    -- Never let a client deflate distance below straight-line distance to sneak past the 30 KM cap.
    v_dist := round(greatest(v_straight, least(p_claimed, v_straight * public.setting_num('fuel.max_route_factor'))), 2);
  end if;
  if v_dist > v_max then
    raise exception '%', public._limit_error_message('passenger', v_max);
  end if;
  return v_dist;
end $$;

-- ---------- 6. Enforced Ride Publishing, Estimating, Instant & Search --
create or replace function public.estimate_contribution(p_vehicle_id uuid, p_seats integer,
  olat float8, olng float8, dlat float8, dlng float8, p_distance_km numeric default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_vehicle public.vehicles; v_mileage numeric; v_straight numeric; v_area uuid; v_max numeric; v_dist numeric; r record;
begin
  select * into v_vehicle from public.vehicles where id = p_vehicle_id and owner_id = auth.uid();
  if v_vehicle.id is null then raise exception 'Vehicle not found'; end if;
  select coalesce(v_vehicle.mileage_kmpl, c.default_mileage_kmpl) into v_mileage
    from public.vehicle_categories c where c.code = v_vehicle.category_code;

  v_straight := public.haversine_km(olat, olng, dlat, dlng)::numeric;
  if v_straight < 0.3 then raise exception 'Origin and destination are too close together'; end if;
  v_area := coalesce(public.resolve_service_area(olat, olng), public.resolve_service_area(dlat, dlng));
  v_max := public.active_max_ride_distance_km(v_area);
  v_dist := case
    when p_distance_km is null then round(v_straight * public.setting_num('fuel.road_factor'), 2)
    else round(greatest(v_straight, least(p_distance_km, v_straight * public.setting_num('fuel.max_route_factor'))), 2)
  end;
  if v_dist > v_max then
    raise exception '%', public._limit_error_message('provider', v_max);
  end if;

  select * into r from public.fuel_contribution(v_dist, v_mileage, public.setting_num('fuel.petrol_price_pkr'),
                                                 p_seats, public.setting_num('commission.rate_percent'));
  return jsonb_build_object(
    'distance_km', v_dist, 'max_distance_km', v_max,
    'mileage_kmpl', v_mileage, 'petrol_price_pkr', public.setting_num('fuel.petrol_price_pkr'),
    'commission_rate', public.setting_num('commission.rate_percent'),
    'seats', p_seats, 'total_fuel_cost', r.total_fuel_cost, 'per_seat_contribution', r.per_seat_contribution,
    'commission_per_seat', r.commission_per_seat, 'net_per_seat', r.net_per_seat
  );
end $$;

drop function if exists public.publish_ride(uuid, text, float8, float8, text, float8, float8, text, timestamptz, integer, float8, float8, numeric, text, text, jsonb, boolean, uuid);

create or replace function public.publish_ride(
  p_vehicle_id uuid,
  p_origin_name text, p_origin_lat float8, p_origin_lng float8,
  p_destination_name text, p_destination_lat float8, p_destination_lng float8,
  p_pickup_name text, p_departure_at timestamptz, p_seats integer,
  p_pickup_lat float8 default null, p_pickup_lng float8 default null,
  p_distance_km numeric default null, p_distance_source text default 'estimated',
  p_notes text default null, p_stops jsonb default '[]'::jsonb,
  p_helmet_available boolean default false, p_campus_id uuid default null,
  p_route_geometry jsonb default null, p_estimated_duration_minutes integer default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v public.vehicles; v_cat public.vehicle_categories; v_area public.service_areas;
  v_area_id uuid; v_max numeric; v_straight numeric; v_dist numeric; v_mileage numeric;
  v_price numeric := public.setting_num('fuel.petrol_price_pkr');
  v_rate numeric := public.setting_num('commission.rate_percent');
  r record; v_id uuid; v_stop jsonb; v_seq int := 0; v_src text; v_dur int;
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

  v_area_id := coalesce(public.resolve_service_area(p_origin_lat, p_origin_lng), public.resolve_service_area(p_destination_lat, p_destination_lng));
  if v_area_id is null then
    raise exception 'Rides are currently only available within our active service area (Quetta, Balochistan).';
  end if;
  select * into v_area from public.service_areas where id = v_area_id;
  if not (v.category_code = any(v_area.allowed_vehicle_categories)) then
    raise exception 'Vehicle category % is not enabled in %', v.category_code, v_area.city_name;
  end if;
  v_max := v_area.maximum_ride_distance_km;

  v_straight := public.haversine_km(p_origin_lat, p_origin_lng, p_destination_lat, p_destination_lng)::numeric;
  if v_straight < 0.3 then raise exception 'Origin and destination are too close together'; end if;

  if p_distance_source not in ('estimated', 'mapbox', 'google', 'osrm') then v_src := 'estimated'; else v_src := p_distance_source; end if;
  if jsonb_typeof(coalesce(p_stops, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_stops, '[]'::jsonb)) > 5 then
    raise exception 'At most 5 route stops';
  end if;

  if p_distance_km is null then
    v_src := 'estimated';
    v_dist := round(v_straight * public.setting_num('fuel.road_factor'), 2);
  else
    v_dist := round(greatest(v_straight, least(p_distance_km, v_straight * public.setting_num('fuel.max_route_factor'))), 2);
  end if;

  if v_dist > v_max then
    perform public._log_distance_check('publish', v_dist, v_max, false,
      public._limit_error_message('provider', v_max), p_origin_lat, p_origin_lng, p_destination_lat, p_destination_lng, v_area_id);
    raise exception '%', public._limit_error_message('provider', v_max);
  end if;

  perform public._log_distance_check('publish', v_dist, v_max, true, null,
    p_origin_lat, p_origin_lng, p_destination_lat, p_destination_lng, v_area_id);

  v_mileage := coalesce(v.mileage_kmpl, v_cat.default_mileage_kmpl);
  v_dur := coalesce(p_estimated_duration_minutes, greatest(3, round((v_dist / 28.0) * 60)::int));
  select * into r from public.fuel_contribution(v_dist, v_mileage, v_price, p_seats, v_rate);

  insert into public.rides(provider_id, vehicle_id, campus_id, origin_name, origin_lat, origin_lng,
    destination_name, destination_lat, destination_lng, pickup_point_name, pickup_lat, pickup_lng, departure_at,
    distance_km, route_distance_km, distance_source, route_geometry, estimated_duration_minutes, service_area_id,
    seats_total, seats_available, fuel_price_pkr, mileage_kmpl, commission_rate,
    total_fuel_cost, per_seat_contribution, notes, helmet_available)
  values (auth.uid(), v.id, coalesce(p_campus_id, (select campus_id from public.profiles where id = auth.uid())),
    trim(p_origin_name), p_origin_lat, p_origin_lng, trim(p_destination_name), p_destination_lat, p_destination_lng,
    trim(p_pickup_name), p_pickup_lat, p_pickup_lng, p_departure_at,
    v_dist, v_dist, v_src, p_route_geometry, v_dur, v_area_id,
    p_seats, p_seats, v_price, v_mileage, v_rate,
    r.total_fuel_cost, r.per_seat_contribution, nullif(trim(p_notes), ''), coalesce(p_helmet_available, false))
  returning id into v_id;

  for v_stop in select * from jsonb_array_elements(coalesce(p_stops, '[]'::jsonb)) loop
    v_seq := v_seq + 1;
    insert into public.ride_stops(ride_id, seq, name, lat, lng)
    values (v_id, v_seq, v_stop->>'name', (v_stop->>'lat')::float8, (v_stop->>'lng')::float8);
  end loop;

  perform public._audit('ride_published', 'ride', v_id::text,
    jsonb_build_object('distance_km', v_dist, 'per_seat', r.per_seat_contribution, 'service_area_id', v_area_id));
  return v_id;
end $$;

create or replace function public._instant_quote(p_seats integer, p_category text,
  olat float8, olng float8, dlat float8, dlng float8, p_distance_km numeric)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_straight numeric; v_area uuid; v_max numeric; v_dist numeric; v_mileage numeric; r record; v_dur int;
begin
  if p_seats < 1 or p_seats > 4 then raise exception 'Seats must be between 1 and 4'; end if;
  select coalesce(max(default_mileage_kmpl) filter (where code = p_category), max(default_mileage_kmpl))
    into v_mileage from public.vehicle_categories where is_active and max_passengers >= p_seats;
  if v_mileage is null then raise exception 'No vehicle category can carry % passenger(s)', p_seats; end if;

  v_straight := public.haversine_km(olat, olng, dlat, dlng)::numeric;
  if v_straight < 0.5 then raise exception 'Pickup and destination are too close'; end if;
  v_area := coalesce(public.resolve_service_area(olat, olng), public.resolve_service_area(dlat, dlng));
  if v_area is null then
    raise exception 'Your selected journey is outside our active Quetta service area.';
  end if;
  v_max := public.active_max_ride_distance_km(v_area);

  v_dist := case
    when p_distance_km is null then round(v_straight * public.setting_num('fuel.road_factor'), 2)
    else round(greatest(v_straight, least(p_distance_km, v_straight * public.setting_num('fuel.max_route_factor'))), 2)
  end;
  if v_dist < 0.5 then raise exception 'Pickup and destination are too close'; end if;
  if v_dist > v_max then
    raise exception '%', public._limit_error_message('passenger', v_max);
  end if;

  v_dur := greatest(3, round((v_dist / 28.0) * 60)::int);
  select * into r from public.fuel_contribution(v_dist, v_mileage, public.setting_num('fuel.petrol_price_pkr'),
                                                 p_seats, public.setting_num('commission.rate_percent'));
  return jsonb_build_object(
    'distance_km', v_dist, 'max_distance_km', v_max, 'estimated_duration_minutes', v_dur, 'service_area_id', v_area,
    'mileage_kmpl', v_mileage, 'petrol_price_pkr', public.setting_num('fuel.petrol_price_pkr'),
    'commission_rate', public.setting_num('commission.rate_percent'), 'total_fuel_cost', r.total_fuel_cost,
    'contribution', round(r.per_seat_contribution * p_seats, 2),
    'commission', round(r.commission_per_seat * p_seats, 2),
    'provider_share', round(r.net_per_seat * p_seats, 2)
  );
end $$;

create or replace function public.request_instant_ride(
  p_pickup_name text, p_pickup_lat float8, p_pickup_lng float8,
  p_dropoff_name text, p_dropoff_lat float8, p_dropoff_lng float8,
  p_seats integer default 1, p_category text default null,
  p_payment_method public.payment_method default 'cash', p_distance_km numeric default null,
  p_distance_source text default 'estimated', p_note text default null, p_campus_id uuid default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p public.profiles; q jsonb; v_id uuid;
  v_stale int := public.setting_num('instant.location_stale_minutes')::int;
  v_max numeric := public.active_max_ride_distance_km();
  v_area uuid := coalesce(public.resolve_service_area(p_pickup_lat, p_pickup_lng), public.resolve_service_area(p_dropoff_lat, p_dropoff_lng));
  v_straight numeric; v_dist numeric; d record;
begin
  p := public._assert_passenger_ok();
  if not coalesce((public.setting_value('instant.enabled'))::boolean, false) then raise exception 'On-demand rides are currently disabled'; end if;
  if p_category is not null and not exists (select 1 from public.vehicle_categories where code = p_category and is_active) then
    raise exception 'Unknown vehicle category';
  end if;
  if p_payment_method not in ('cash', 'digital') or not (public.setting_value('payments.methods') ? p_payment_method::text) then
    raise exception 'Payment method not available';
  end if;
  if coalesce(trim(p_pickup_name), '') = '' or coalesce(trim(p_dropoff_name), '') = '' then raise exception 'Pickup and destination are required'; end if;
  if exists (select 1 from public.ride_passengers t join public.rides r on r.id = t.ride_id
             where t.passenger_id = p.id and t.status in ('confirmed', 'picked_up') and r.status = 'in_progress') then
    raise exception 'You already have a ride in progress';
  end if;

  v_straight := public.haversine_km(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng)::numeric;
  v_dist := case
    when p_distance_km is null then round(v_straight * public.setting_num('fuel.road_factor'), 2)
    else round(greatest(v_straight, least(p_distance_km, v_straight * public.setting_num('fuel.max_route_factor'))), 2)
  end;
  if v_dist > v_max then
    perform public._log_distance_check('instant_request', v_dist, v_max, false,
      public._limit_error_message('passenger', v_max), p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, v_area);
    raise exception '%', public._limit_error_message('passenger', v_max);
  end if;

  q := public._instant_quote(p_seats, p_category, p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, p_distance_km);
  perform public._log_distance_check('instant_request', (q->>'distance_km')::numeric, v_max, true, null,
    p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, v_area);

  begin
    insert into public.instant_requests(passenger_id, campus_id, pickup_name, pickup_lat, pickup_lng, dropoff_name, dropoff_lat, dropoff_lng,
      seats, vehicle_category, payment_method, distance_km, distance_source, quoted_contribution, note, expires_at)
    values (p.id, coalesce(p_campus_id, p.campus_id), trim(p_pickup_name), p_pickup_lat, p_pickup_lng, trim(p_dropoff_name), p_dropoff_lat, p_dropoff_lng,
      p_seats, p_category, p_payment_method, (q->>'distance_km')::numeric,
      case when p_distance_source in ('mapbox', 'osrm', 'google') and p_distance_km is not null then p_distance_source else 'estimated' end,
      (q->>'contribution')::numeric, nullif(trim(p_note), ''),
      now() + make_interval(mins => public.setting_num('instant.request_timeout_minutes')::int))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'You already have a ride request searching for a driver' using errcode = '23505';
  end;

  for d in select a.provider_id from public.driver_availability a join public.vehicles v on v.id = a.vehicle_id
           where a.is_online and a.updated_at > now() - make_interval(mins => v_stale) and a.provider_id <> p.id
             and not public._provider_busy(a.provider_id) and not public.is_blocked_between(a.provider_id, p.id)
             and (p_category is null or v.category_code = p_category) and v.passenger_capacity >= p_seats
             and public.haversine_km(a.lat, a.lng, p_pickup_lat, p_pickup_lng) <= public.setting_num('instant.search_radius_km') loop
    perform public._notify(d.provider_id, 'instant_request', 'New ride request nearby',
      trim(p_pickup_name) || ' → ' || trim(p_dropoff_name) || ' · Rs. ' || (q->>'contribution'), jsonb_build_object('instant_request_id', v_id));
  end loop;
  return v_id;
end $$;

create or replace function public.accept_instant_request(p_request_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.instant_requests; a public.driver_availability; v public.vehicles; v_mileage numeric; c record;
  v_price numeric := public.setting_num('fuel.petrol_price_pkr'); v_rate numeric := public.setting_num('commission.rate_percent');
  v_max numeric := public.active_max_ride_distance_km();
  v_area uuid;
  v_ride uuid; v_req uuid; v_amount numeric; v_dur int;
begin
  select * into a from public.driver_availability where provider_id = auth.uid();
  if a.provider_id is null or not a.is_online then raise exception 'Go online to accept requests'; end if;
  v := public._assert_can_publish(a.vehicle_id);
  if public._provider_busy(auth.uid()) then raise exception 'Finish your current ride first'; end if;

  select * into r from public.instant_requests where id = p_request_id for update;
  if r.id is null then raise exception 'Request not found'; end if;
  if r.status <> 'searching' or r.expires_at <= now() then raise exception 'This request is no longer available'; end if;
  if r.passenger_id = auth.uid() then raise exception 'You cannot accept your own request'; end if;
  if public.is_blocked_between(auth.uid(), r.passenger_id) then raise exception 'This request is no longer available'; end if;
  if r.vehicle_category is not null and r.vehicle_category <> v.category_code then raise exception 'Your vehicle does not match this request'; end if;
  if v.passenger_capacity < r.seats then raise exception 'Your vehicle does not have enough seats'; end if;
  if (select account_status from public.profiles where id = r.passenger_id) <> 'active' then raise exception 'This request is no longer available'; end if;
  if r.distance_km > v_max then
    raise exception '%', public._limit_error_message('provider', v_max);
  end if;

  v_area := coalesce(public.resolve_service_area(r.pickup_lat, r.pickup_lng), public.resolve_service_area(r.dropoff_lat, r.dropoff_lng));
  v_dur := greatest(3, round((r.distance_km / 28.0) * 60)::int);
  select coalesce(v.mileage_kmpl, vc.default_mileage_kmpl) into v_mileage from public.vehicle_categories vc where vc.code = v.category_code;
  select * into c from public.fuel_contribution(r.distance_km, v_mileage, v_price, r.seats, v_rate);
  v_amount := least(r.quoted_contribution, round(c.per_seat_contribution * r.seats, 2));

  insert into public.rides(provider_id, vehicle_id, campus_id, origin_name, origin_lat, origin_lng, destination_name, destination_lat,
    destination_lng, pickup_point_name, pickup_lat, pickup_lng, departure_at, distance_km, route_distance_km, distance_source,
    estimated_duration_minutes, service_area_id, seats_total, seats_available,
    fuel_price_pkr, mileage_kmpl, commission_rate, total_fuel_cost, per_seat_contribution, notes, helmet_available, is_instant)
  values (auth.uid(), v.id, r.campus_id, r.pickup_name, r.pickup_lat, r.pickup_lng, r.dropoff_name, r.dropoff_lat, r.dropoff_lng,
    r.pickup_name, r.pickup_lat, r.pickup_lng, now() + interval '1 minute', r.distance_km, r.distance_km,
    case when r.distance_source in ('estimated', 'mapbox', 'google', 'osrm') then r.distance_source else 'estimated' end,
    v_dur, v_area, r.seats, r.seats,
    v_price, v_mileage, v_rate, c.total_fuel_cost, round(v_amount / r.seats, 2), r.note, v.category_code = 'bike', true)
  returning id into v_ride;

  insert into public.ride_requests(ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lng, dropoff_name, dropoff_lat, dropoff_lng,
    segment_km, quoted_contribution, quoted_commission, payment_method, message)
  values (v_ride, r.passenger_id, r.seats, r.pickup_name, r.pickup_lat, r.pickup_lng, r.dropoff_name, r.dropoff_lat, r.dropoff_lng,
    r.distance_km, v_amount, round(v_amount * v_rate / 100, 2), r.payment_method, r.note)
  returning id into v_req;

  perform public.respond_booking(v_req, true, null);
  perform public.start_ride(v_ride);
  update public.instant_requests set status = 'accepted', accepted_by = auth.uid(), ride_id = v_ride where id = r.id;
  perform public._notify(r.passenger_id, 'instant_accepted', 'Driver on the way',
    (select full_name from public.profiles where id = auth.uid()) || ' accepted your ride. Open the app to track them and see your pickup code.',
    jsonb_build_object('ride_id', v_ride));
  return v_ride;
end $$;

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
      dropoff_name, dropoff_lat, dropoff_lng, segment_km, quoted_contribution, quoted_commission, payment_method, message)
    values (rd.id, p.id, p_seats, trim(p_pickup_name), p_pickup_lat, p_pickup_lng, trim(p_dropoff_name), p_dropoff_lat, p_dropoff_lng,
      v_seg, (q->>'contribution')::numeric, (q->>'commission')::numeric, p_payment_method,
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
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_max numeric := public.active_max_ride_distance_km();
  v_straight numeric;
begin
  if p_pickup_lat is not null and p_pickup_lng is not null and p_dest_lat is not null and p_dest_lng is not null then
    v_straight := public.haversine_km(p_pickup_lat, p_pickup_lng, p_dest_lat, p_dest_lng)::numeric;
    if v_straight > v_max then
      raise exception '%', public._limit_error_message('passenger', v_max);
    end if;
  end if;

  return query
  with base as (
    select r.*, p.full_name, p.user_category, p.verification_status, p.rating_avg, p.rating_count, p.avatar_path,
           v.category_code, v.make, v.model, v.color, v.plate_normalized,
           coalesce((select jsonb_agg(jsonb_build_object('seq', s.seq, 'name', s.name, 'lat', s.lat, 'lng', s.lng) order by s.seq)
                     from public.ride_stops s where s.ride_id = r.id), '[]'::jsonb) as stops_json
    from public.rides r
    join public.profiles p on p.id = r.provider_id
    join public.vehicles v on v.id = r.vehicle_id
    where r.status = 'scheduled' and r.departure_at > now()
      and r.distance_km <= v_max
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
end $$;

-- ---------- 7. Recurring Commute Distance Guard ----------------------
create or replace function public.tg_commute_distance_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_max numeric := public.active_max_ride_distance_km();
  v_est numeric := round((public.haversine_km(new.pickup_lat, new.pickup_lng, new.destination_lat, new.destination_lng)::numeric) * public.setting_num('fuel.road_factor'), 2);
begin
  if public.haversine_km(new.pickup_lat, new.pickup_lng, new.destination_lat, new.destination_lng) < 0.3 then
    raise exception 'Pickup and destination are too close together';
  end if;
  if public.haversine_km(new.pickup_lat, new.pickup_lng, new.destination_lat, new.destination_lng) > v_max or v_est > v_max * 1.15 then
    raise exception '%', public._limit_error_message('passenger', v_max);
  end if;
  return new;
end $$;

drop trigger if exists recurring_commutes_distance_guard on public.recurring_commutes;
create trigger recurring_commutes_distance_guard
  before insert or update of pickup_lat, pickup_lng, destination_lat, destination_lng
  on public.recurring_commutes
  for each row execute function public.tg_commute_distance_guard();

-- ---------- 8. Admin Live Location & Service Area APIs ---------------
create or replace function public.admin_live_location_overview()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_stale int := coalesce((public.setting_num('instant.location_stale_minutes'))::int, 10);
  v_max numeric := public.active_max_ride_distance_km();
begin
  if not public.is_admin() then raise exception 'Admin only' using errcode = '42501'; end if;

  return jsonb_build_object(
    'configured_max_distance_km', v_max,
    'service_areas', coalesce((
      select jsonb_agg(to_jsonb(sa) order by (lower(sa.city_name) = 'quetta') desc, sa.city_name)
      from public.service_areas sa
    ), '[]'::jsonb),
    'active_rides', coalesce((
      select jsonb_agg(x order by (x->>'status' = 'in_progress') desc, x->>'departure_at' asc)
      from (
        select jsonb_build_object(
          'id', r.id,
          'status', r.status,
          'is_instant', r.is_instant,
          'origin_name', r.origin_name,
          'origin_lat', r.origin_lat,
          'origin_lng', r.origin_lng,
          'pickup_point_name', r.pickup_point_name,
          'pickup_lat', coalesce(r.pickup_lat, r.origin_lat),
          'pickup_lng', coalesce(r.pickup_lng, r.origin_lng),
          'destination_name', r.destination_name,
          'destination_lat', r.destination_lat,
          'destination_lng', r.destination_lng,
          'distance_km', r.distance_km,
          'distance_source', r.distance_source,
          'estimated_duration_minutes', r.estimated_duration_minutes,
          'route_geometry', r.route_geometry,
          'departure_at', r.departure_at,
          'provider_name', p.full_name,
          'provider_phone', p.phone,
          'vehicle_category', v.category_code,
          'vehicle_label', v.make || ' ' || v.model || ' (' || v.plate_normalized || ')',
          'latest_location', (
            select jsonb_build_object(
              'lat', rl.lat, 'lng', rl.lng, 'recorded_at', rl.recorded_at,
              'heading', rl.heading, 'speed_mps', rl.speed_mps
            )
            from public.ride_locations rl
            where rl.ride_id = r.id
            order by rl.recorded_at desc
            limit 1
          )
        ) as x
        from public.rides r
        join public.profiles p on p.id = r.provider_id
        join public.vehicles v on v.id = r.vehicle_id
        where r.status in ('in_progress', 'scheduled')
          and r.departure_at > now() - interval '6 hours'
          and public.admin_can_access_profile(r.provider_id)
        order by (r.status = 'in_progress') desc, r.departure_at asc
        limit 60
      ) q
    ), '[]'::jsonb),
    'online_drivers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'provider_id', a.provider_id,
        'provider_name', p.full_name,
        'vehicle_category', v.category_code,
        'vehicle_label', v.make || ' ' || v.model,
        'lat', a.lat,
        'lng', a.lng,
        'updated_at', a.updated_at
      ))
      from public.driver_availability a
      join public.profiles p on p.id = a.provider_id
      join public.vehicles v on v.id = a.vehicle_id
      where a.is_online
        and a.lat is not null and a.lng is not null
        and a.updated_at > now() - make_interval(mins => v_stale)
        and public.admin_can_access_profile(a.provider_id)
    ), '[]'::jsonb),
    'stats', jsonb_build_object(
      'rides_within_limit_total', (select count(*) from public.rides r where r.distance_km <= v_max and (public.is_super_admin() or public.admin_can_access_profile(r.provider_id))),
      'rides_within_limit_30d', (select count(*) from public.rides r where r.created_at > now() - interval '30 days' and r.distance_km <= v_max and (public.is_super_admin() or public.admin_can_access_profile(r.provider_id))),
      'rejected_over_limit_total', (select count(*) from public.distance_validation_logs where not allowed),
      'rejected_over_limit_30d', (select count(*) from public.distance_validation_logs where not allowed and created_at > now() - interval '30 days'),
      'active_in_progress', (select count(*) from public.rides r where r.status = 'in_progress' and (public.is_super_admin() or public.admin_can_access_profile(r.provider_id))),
      'avg_distance_km', coalesce((select round(avg(distance_km), 2) from public.rides r where r.created_at > now() - interval '30 days'), 0),
      'max_recorded_km', coalesce((select max(distance_km) from public.rides r where r.created_at > now() - interval '30 days'), 0),
      'total_distance_km', coalesce((select round(sum(distance_km), 1) from public.rides r where r.status = 'completed' and r.created_at > now() - interval '30 days'), 0)
    ),
    'recent_rejections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'action_type', l.action_type,
        'distance_km', l.distance_km,
        'max_allowed_km', l.max_allowed_km,
        'reason', l.reason,
        'created_at', l.created_at
      ) order by l.created_at desc)
      from (select * from public.distance_validation_logs where not allowed order by created_at desc limit 15) l
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_upsert_service_area(
  p_id uuid default null,
  p_city_name text default null,
  p_province text default null,
  p_country text default 'Pakistan',
  p_center_latitude float8 default 30.1798,
  p_center_longitude float8 default 66.9750,
  p_radius_km numeric default 30,
  p_maximum_ride_distance_km numeric default 30,
  p_allowed_vehicle_categories text[] default array['bike', 'car']::text[],
  p_is_active boolean default true
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform public._require_super_admin();
  if coalesce(trim(p_city_name), '') = '' or coalesce(trim(p_province), '') = '' then
    raise exception 'City name and province are required';
  end if;
  if p_maximum_ride_distance_km is null or p_maximum_ride_distance_km < 1 or p_maximum_ride_distance_km > 150 then
    raise exception 'Maximum ride distance must be between 1 and 150 KM';
  end if;
  if p_radius_km is null or p_radius_km < 1 or p_radius_km > 150 then
    raise exception 'Service radius must be between 1 and 150 KM';
  end if;

  if p_id is not null then
    update public.service_areas set
      city_name = trim(p_city_name),
      province = trim(p_province),
      country = coalesce(nullif(trim(p_country), ''), 'Pakistan'),
      center_latitude = p_center_latitude,
      center_longitude = p_center_longitude,
      radius_km = p_radius_km,
      maximum_ride_distance_km = p_maximum_ride_distance_km,
      allowed_vehicle_categories = coalesce(p_allowed_vehicle_categories, array['bike', 'car']::text[]),
      is_active = coalesce(p_is_active, true),
      updated_at = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'Service area not found'; end if;
  else
    insert into public.service_areas (
      city_name, province, country, center_latitude, center_longitude,
      radius_km, maximum_ride_distance_km, allowed_vehicle_categories, is_active
    ) values (
      trim(p_city_name), trim(p_province), coalesce(nullif(trim(p_country), ''), 'Pakistan'),
      p_center_latitude, p_center_longitude, p_radius_km, p_maximum_ride_distance_km,
      coalesce(p_allowed_vehicle_categories, array['bike', 'car']::text[]), coalesce(p_is_active, true)
    )
    returning id into v_id;
  end if;

  if lower(trim(p_city_name)) = 'quetta' then
    update public.admin_settings
    set value = to_jsonb(p_maximum_ride_distance_km), updated_by = auth.uid(), updated_at = now()
    where key = 'location.max_ride_distance_km';
  end if;

  perform public._audit('service_area_saved', 'service_area', v_id::text,
    jsonb_build_object('city', trim(p_city_name), 'max_km', p_maximum_ride_distance_km, 'is_active', p_is_active));
  return v_id;
end $$;

create or replace function public.admin_update_max_ride_distance(p_area_id uuid, p_max_km numeric)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_area public.service_areas;
begin
  perform public._require_super_admin();
  if p_max_km is null or p_max_km < 1 or p_max_km > 150 then
    raise exception 'Maximum ride distance must be between 1 and 150 KM';
  end if;
  select * into v_area from public.service_areas where id = p_area_id for update;
  if v_area.id is null then raise exception 'Service area not found'; end if;

  update public.service_areas
  set maximum_ride_distance_km = p_max_km, updated_at = now()
  where id = p_area_id;

  if lower(v_area.city_name) = 'quetta' then
    update public.admin_settings
    set value = to_jsonb(p_max_km), updated_by = auth.uid(), updated_at = now()
    where key = 'location.max_ride_distance_km';
  end if;

  perform public._audit('max_ride_distance_updated', 'service_area', p_area_id::text,
    jsonb_build_object('city', v_area.city_name, 'old_max_km', v_area.maximum_ride_distance_km, 'new_max_km', p_max_km));
end $$;

-- ---------- 9. RLS & Function Execute Grants -------------------------
alter table public.service_areas enable row level security;
alter table public.distance_validation_logs enable row level security;

revoke all on public.service_areas, public.distance_validation_logs from anon;
grant select on public.service_areas to anon, authenticated;
grant select on public.distance_validation_logs to authenticated;

drop policy if exists service_areas_read on public.service_areas;
create policy service_areas_read on public.service_areas
  for select to anon, authenticated
  using (is_active or public.is_admin());

drop policy if exists service_areas_write on public.service_areas;
create policy service_areas_write on public.service_areas
  for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists distance_logs_read on public.distance_validation_logs;
create policy distance_logs_read on public.distance_validation_logs
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists ride_locations_insert on public.ride_locations;
create policy ride_locations_insert on public.ride_locations for insert to authenticated
  with check (
    coalesce(recorded_by, auth.uid()) = auth.uid()
    and (provider_id is null or provider_id = auth.uid())
    and exists (
      select 1 from public.rides r
      where r.id = ride_id and r.provider_id = auth.uid() and r.status = 'in_progress'
    )
  );

revoke execute on function
  public._limit_error_message(text, numeric),
  public._log_distance_check(text, numeric, numeric, boolean, text, float8, float8, float8, float8, uuid)
  from public, anon, authenticated;

grant execute on function
  public.active_max_ride_distance_km(uuid),
  public.resolve_service_area(float8, float8),
  public.tg_ride_locations_sync_provider(),
  public.tg_commute_distance_guard(),
  public.publish_ride(uuid, text, float8, float8, text, float8, float8, text, timestamptz, integer, float8, float8, numeric, text, text, jsonb, boolean, uuid, jsonb, integer),
  public.estimate_contribution(uuid, integer, float8, float8, float8, float8, numeric),
  public.quote_instant_ride(integer, text, float8, float8, float8, float8, numeric),
  public.request_instant_ride(text, float8, float8, text, float8, float8, integer, text, public.payment_method, numeric, text, text, uuid),
  public.accept_instant_request(uuid),
  public.request_booking(uuid, integer, text, text, float8, float8, float8, float8, public.payment_method, text),
  public.search_rides(float8, float8, float8, float8, date, time, time, text, integer, numeric, uuid, numeric, integer),
  public.admin_live_location_overview(),
  public.admin_upsert_service_area(uuid, text, text, text, float8, float8, numeric, numeric, text[], boolean),
  public.admin_update_max_ride_distance(uuid, numeric)
  to authenticated;

grant execute on all functions in schema public to service_role;
