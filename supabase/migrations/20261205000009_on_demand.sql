-- =====================================================================
-- URS — On-demand rides ("Ride now").
-- A passenger requests an immediate ride; nearby online providers see it
-- live and the first to accept gets it (row lock => exactly one winner).
-- Pricing is unchanged: petrol cost-sharing, driver + requested seats,
-- computed only here. The passenger is never charged more than the quote
-- shown at request time.
-- An accepted request becomes an ordinary ride + trip, so OTPs, live GPS,
-- payments, commission, ratings and SOS all reuse the existing machinery.
-- =====================================================================

create type public.instant_status as enum ('searching', 'accepted', 'cancelled', 'expired');

create table public.driver_availability (
  provider_id  uuid primary key references public.profiles(id) on delete cascade,
  vehicle_id   uuid not null references public.vehicles(id),
  is_online    boolean not null default false,
  lat          double precision check (lat between -90 and 90),
  lng          double precision check (lng between -180 and 180),
  updated_at   timestamptz not null default now()
);
create index driver_availability_online_idx on public.driver_availability(is_online, updated_at);

create table public.instant_requests (
  id                   uuid primary key default gen_random_uuid(),
  passenger_id         uuid not null references public.profiles(id),
  campus_id            uuid references public.campuses(id),
  pickup_name          text not null check (char_length(pickup_name) between 2 and 160),
  pickup_lat           double precision not null check (pickup_lat between -90 and 90),
  pickup_lng           double precision not null check (pickup_lng between -180 and 180),
  dropoff_name         text not null check (char_length(dropoff_name) between 2 and 160),
  dropoff_lat          double precision not null check (dropoff_lat between -90 and 90),
  dropoff_lng          double precision not null check (dropoff_lng between -180 and 180),
  seats                smallint not null check (seats between 1 and 4),
  vehicle_category     text references public.vehicle_categories(code),
  payment_method       public.payment_method not null,
  distance_km          numeric(8,2) not null,
  distance_source      text not null default 'estimated',
  quoted_contribution  numeric(12,2) not null,
  note                 text check (char_length(note) <= 300),
  status               public.instant_status not null default 'searching',
  accepted_by          uuid references public.profiles(id),
  ride_id              uuid references public.rides(id),
  expires_at           timestamptz not null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create unique index instant_requests_one_live on public.instant_requests(passenger_id) where status = 'searching';
create index instant_requests_search_idx on public.instant_requests(status, expires_at);
create trigger instant_requests_updated before update on public.instant_requests
  for each row execute function public.tg_set_updated_at();

alter table public.rides add column is_instant boolean not null default false;

insert into public.admin_settings (key, value, description, is_public) values
  ('instant.enabled',               'true', 'Allow on-demand "Ride now" requests', true),
  ('instant.search_radius_km',      '5',    'Online providers within this distance of the pickup see a request', true),
  ('instant.request_timeout_minutes','5',   'A request nobody accepts expires after this many minutes', true),
  ('instant.location_stale_minutes','10',   'Providers whose location is older than this are treated as offline', true)
on conflict (key) do nothing;

-- Range validation for the new settings (admin_update_setting already enforces types).
create or replace function public.tg_instant_settings_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare v numeric;
begin
  if new.key in ('instant.search_radius_km', 'instant.request_timeout_minutes', 'instant.location_stale_minutes') then
    v := (new.value #>> '{}')::numeric;
    if (new.key = 'instant.search_radius_km' and (v < 0.5 or v > 30))
       or (new.key = 'instant.request_timeout_minutes' and (v < 1 or v > 30))
       or (new.key = 'instant.location_stale_minutes' and (v < 2 or v > 60)) then
      raise exception 'Value % is out of the allowed range for %', v, new.key;
    end if;
  end if;
  return new;
end $$;
create trigger admin_settings_instant_guard before update on public.admin_settings
  for each row execute function public.tg_instant_settings_guard();

-- ---------- Helpers ---------------------------------------------------
create or replace function public._instant_quote(p_seats integer, p_category text,
  olat float8, olng float8, dlat float8, dlng float8, p_distance_km numeric)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_dist numeric; v_mileage numeric; r record;
begin
  if p_seats < 1 or p_seats > 4 then raise exception 'Seats must be between 1 and 4'; end if;
  -- Without a category the most economical one is quoted; the final amount
  -- is recomputed with the accepting vehicle and capped at this quote.
  select coalesce(max(default_mileage_kmpl) filter (where code = p_category), max(default_mileage_kmpl))
    into v_mileage from public.vehicle_categories where is_active and max_passengers >= p_seats;
  if v_mileage is null then raise exception 'No vehicle category can carry % passenger(s)', p_seats; end if;
  v_dist := public.bounded_distance_km(olat, olng, dlat, dlng, p_distance_km);
  if v_dist < 0.5 then raise exception 'Pickup and destination are too close'; end if;
  select * into r from public.fuel_contribution(v_dist, v_mileage, public.setting_num('fuel.petrol_price_pkr'),
                                                 p_seats, public.setting_num('commission.rate_percent'));
  return jsonb_build_object('distance_km', v_dist, 'mileage_kmpl', v_mileage,
    'petrol_price_pkr', public.setting_num('fuel.petrol_price_pkr'), 'commission_rate', public.setting_num('commission.rate_percent'),
    'total_fuel_cost', r.total_fuel_cost, 'contribution', round(r.per_seat_contribution * p_seats, 2),
    'commission', round(r.commission_per_seat * p_seats, 2), 'provider_share', round(r.net_per_seat * p_seats, 2));
end $$;

create or replace function public._provider_busy(p uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.rides r where r.provider_id = p and r.is_instant and r.status in ('scheduled', 'in_progress'))
      or exists (select 1 from public.rides r where r.provider_id = p and r.status = 'in_progress');
$$;

-- ---------- Passenger API --------------------------------------------
create or replace function public.quote_instant_ride(p_seats integer, p_category text,
  olat float8, olng float8, dlat float8, dlng float8, p_distance_km numeric default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_stale int := public.setting_num('instant.location_stale_minutes')::int;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  return public._instant_quote(p_seats, p_category, olat, olng, dlat, dlng, p_distance_km)
    || jsonb_build_object('drivers_nearby', (
      select count(*) from public.driver_availability a join public.vehicles v on v.id = a.vehicle_id
      where a.is_online and a.updated_at > now() - make_interval(mins => v_stale)
        and a.provider_id <> auth.uid() and not public._provider_busy(a.provider_id)
        and (p_category is null or v.category_code = p_category) and v.passenger_capacity >= p_seats
        and public.haversine_km(a.lat, a.lng, olat, olng) <= public.setting_num('instant.search_radius_km')));
end $$;

create or replace function public.request_instant_ride(
  p_pickup_name text, p_pickup_lat float8, p_pickup_lng float8,
  p_dropoff_name text, p_dropoff_lat float8, p_dropoff_lng float8,
  p_seats integer default 1, p_category text default null,
  p_payment_method public.payment_method default 'cash', p_distance_km numeric default null,
  p_distance_source text default 'estimated', p_note text default null, p_campus_id uuid default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare p public.profiles; q jsonb; v_id uuid; v_stale int := public.setting_num('instant.location_stale_minutes')::int; d record;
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
  q := public._instant_quote(p_seats, p_category, p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, p_distance_km);
  begin
    insert into public.instant_requests(passenger_id, campus_id, pickup_name, pickup_lat, pickup_lng, dropoff_name, dropoff_lat, dropoff_lng,
      seats, vehicle_category, payment_method, distance_km, distance_source, quoted_contribution, note, expires_at)
    values (p.id, coalesce(p_campus_id, p.campus_id), trim(p_pickup_name), p_pickup_lat, p_pickup_lng, trim(p_dropoff_name), p_dropoff_lat, p_dropoff_lng,
      p_seats, p_category, p_payment_method, (q->>'distance_km')::numeric,
      case when p_distance_source = 'mapbox' and p_distance_km is not null then 'mapbox' else 'estimated' end,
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

create or replace function public.cancel_instant_request(p_request_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.instant_requests;
begin
  select * into r from public.instant_requests where id = p_request_id for update;
  if r.id is null or r.passenger_id <> auth.uid() then raise exception 'Request not found'; end if;
  if r.status <> 'searching' then raise exception 'This request is already %', r.status; end if;
  update public.instant_requests set status = 'cancelled' where id = r.id;
end $$;

-- Either party may cancel an accepted on-demand trip before pickup.
create or replace function public.cancel_instant_trip(p_ride_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare rd public.rides; t public.ride_passengers; v_by_provider boolean;
begin
  select * into rd from public.rides where id = p_ride_id for update;
  if rd.id is null or not rd.is_instant then raise exception 'Ride not found'; end if;
  select * into t from public.ride_passengers where ride_id = rd.id order by created_at limit 1 for update;
  v_by_provider := rd.provider_id = auth.uid();
  if not v_by_provider and (t.id is null or t.passenger_id <> auth.uid()) then raise exception 'Ride not found'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Please give a reason for cancelling'; end if;
  if rd.status not in ('scheduled', 'in_progress') or t.status <> 'confirmed' then
    raise exception 'The trip can no longer be cancelled (passenger already picked up)';
  end if;
  update public.ride_passengers set status = 'cancelled' where id = t.id;
  update public.ride_requests set status = case when v_by_provider then 'cancelled_by_provider' else 'cancelled_by_passenger' end::public.request_status,
    response_note = p_reason where id = t.request_id;
  update public.rides set status = 'cancelled', cancel_reason = p_reason, cancelled_at = now(), seats_available = seats_total where id = rd.id;
  perform public._audit(case when v_by_provider then 'instant_cancelled_by_provider' else 'instant_cancelled_by_passenger' end,
                        'ride', rd.id::text, jsonb_build_object('reason', p_reason));
  perform public._notify(case when v_by_provider then t.passenger_id else rd.provider_id end, 'ride_cancelled', 'Ride cancelled',
    case when v_by_provider then 'Your driver cancelled: ' else 'The passenger cancelled: ' end || p_reason, jsonb_build_object('ride_id', rd.id));
end $$;

-- ---------- Provider API ---------------------------------------------
create or replace function public.set_driver_online(p_vehicle_id uuid, p_lat float8, p_lng float8)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.vehicles;
begin
  v := public._assert_can_publish(p_vehicle_id);
  if not coalesce((public.setting_value('instant.enabled'))::boolean, false) then raise exception 'On-demand rides are currently disabled'; end if;
  if p_lat is null or p_lng is null then raise exception 'Location is required to go online'; end if;
  insert into public.driver_availability(provider_id, vehicle_id, is_online, lat, lng, updated_at)
  values (auth.uid(), v.id, true, p_lat, p_lng, now())
  on conflict (provider_id) do update set vehicle_id = excluded.vehicle_id, is_online = true, lat = excluded.lat, lng = excluded.lng, updated_at = now();
end $$;

create or replace function public.update_driver_location(p_lat float8, p_lng float8)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.driver_availability set lat = p_lat, lng = p_lng, updated_at = now()
    where provider_id = auth.uid() and is_online;
  if not found then raise exception 'You are offline'; end if;
end $$;

create or replace function public.set_driver_offline()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.driver_availability set is_online = false, updated_at = now() where provider_id = auth.uid();
end $$;

create or replace function public.get_nearby_instant_requests()
returns table(id uuid, pickup_name text, pickup_lat float8, pickup_lng float8, dropoff_name text, dropoff_lat float8, dropoff_lng float8,
  seats smallint, vehicle_category text, payment_method public.payment_method, distance_km numeric, quoted_contribution numeric,
  note text, expires_at timestamptz, created_at timestamptz, pickup_km numeric, passenger_name text, passenger_category public.user_category,
  passenger_rating numeric, passenger_rating_count integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select r.id, r.pickup_name, r.pickup_lat, r.pickup_lng, r.dropoff_name, r.dropoff_lat, r.dropoff_lng, r.seats, r.vehicle_category,
    r.payment_method, r.distance_km, r.quoted_contribution, r.note, r.expires_at, r.created_at,
    round(public.haversine_km(a.lat, a.lng, r.pickup_lat, r.pickup_lng)::numeric, 2),
    p.full_name, p.user_category, p.rating_avg, p.rating_count
  from public.driver_availability a
  join public.vehicles v on v.id = a.vehicle_id
  join public.instant_requests r on r.status = 'searching' and r.expires_at > now()
  join public.profiles p on p.id = r.passenger_id
  where a.provider_id = auth.uid() and a.is_online
    and r.passenger_id <> a.provider_id
    and not public.is_blocked_between(a.provider_id, r.passenger_id)
    and (r.vehicle_category is null or r.vehicle_category = v.category_code)
    and v.passenger_capacity >= r.seats
    and public.haversine_km(a.lat, a.lng, r.pickup_lat, r.pickup_lng) <= public.setting_num('instant.search_radius_km')
  order by 16, r.created_at;
$$;

-- First accept wins: the request row is locked, so concurrent accepts
-- serialise and every later one sees status <> 'searching'.
create or replace function public.accept_instant_request(p_request_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r public.instant_requests; a public.driver_availability; v public.vehicles; v_mileage numeric; c record;
  v_price numeric := public.setting_num('fuel.petrol_price_pkr'); v_rate numeric := public.setting_num('commission.rate_percent');
  v_ride uuid; v_req uuid; v_amount numeric;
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

  select coalesce(v.mileage_kmpl, vc.default_mileage_kmpl) into v_mileage from public.vehicle_categories vc where vc.code = v.category_code;
  select * into c from public.fuel_contribution(r.distance_km, v_mileage, v_price, r.seats, v_rate);
  -- Never more than the passenger was quoted.
  v_amount := least(r.quoted_contribution, round(c.per_seat_contribution * r.seats, 2));

  insert into public.rides(provider_id, vehicle_id, campus_id, origin_name, origin_lat, origin_lng, destination_name, destination_lat,
    destination_lng, pickup_point_name, pickup_lat, pickup_lng, departure_at, distance_km, distance_source, seats_total, seats_available,
    fuel_price_pkr, mileage_kmpl, commission_rate, total_fuel_cost, per_seat_contribution, notes, helmet_available, is_instant)
  values (auth.uid(), v.id, r.campus_id, r.pickup_name, r.pickup_lat, r.pickup_lng, r.dropoff_name, r.dropoff_lat, r.dropoff_lng,
    r.pickup_name, r.pickup_lat, r.pickup_lng, now() + interval '1 minute', r.distance_km, r.distance_source, r.seats, r.seats,
    v_price, v_mileage, v_rate, c.total_fuel_cost, round(v_amount / r.seats, 2), r.note, v.category_code = 'bike', true)
  returning id into v_ride;

  insert into public.ride_requests(ride_id, passenger_id, seats, pickup_name, pickup_lat, pickup_lng, dropoff_name, dropoff_lat, dropoff_lng,
    segment_km, quoted_contribution, quoted_commission, payment_method, message)
  values (v_ride, r.passenger_id, r.seats, r.pickup_name, r.pickup_lat, r.pickup_lng, r.dropoff_name, r.dropoff_lat, r.dropoff_lng,
    r.distance_km, v_amount, round(v_amount * v_rate / 100, 2), r.payment_method, r.note)
  returning id into v_req;

  perform public.respond_booking(v_req, true, null);   -- creates the trip + OTPs, notifies the passenger
  perform public.start_ride(v_ride);                     -- en route: live GPS sharing starts
  update public.instant_requests set status = 'accepted', accepted_by = auth.uid(), ride_id = v_ride where id = r.id;
  perform public._notify(r.passenger_id, 'instant_accepted', 'Driver on the way',
    (select full_name from public.profiles where id = auth.uid()) || ' accepted your ride. Open the app to track them and see your pickup code.',
    jsonb_build_object('ride_id', v_ride));
  return v_ride;
end $$;

create or replace function public.expire_instant_requests() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int; m int;
begin
  update public.instant_requests set status = 'expired' where status = 'searching' and expires_at <= now();
  get diagnostics n = row_count;
  update public.driver_availability set is_online = false
    where is_online and updated_at < now() - make_interval(mins => public.setting_num('instant.location_stale_minutes')::int);
  get diagnostics m = row_count;
  return n + m;
end $$;

-- Hook into the hourly job (clients also expire lazily: accept checks expires_at).
create or replace function public.run_maintenance()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_exp int; v_loc int; v_res jsonb; v_commute int; v_inst int;
begin
  if not public.is_privileged_context() and not public.is_super_admin() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.ride_requests rq set status = 'expired'
    from public.rides r
    where r.id = rq.ride_id and rq.status = 'pending'
      and (r.departure_at <= now() or rq.created_at < now() - make_interval(mins => public.setting_num('booking.request_expiry_minutes')::int));
  get diagnostics v_exp = row_count;
  delete from public.ride_locations where recorded_at < now() - make_interval(days => public.setting_num('location.retention_days')::int);
  get diagnostics v_loc = row_count;
  v_inst := public.expire_instant_requests();
  v_res := public.enforce_commission_rules();
  v_commute := public._notify_commute_matches();
  return v_res || jsonb_build_object('requests_expired', v_exp, 'locations_purged', v_loc, 'commute_notifications', v_commute,
                                     'instant_expired', v_inst);
end $$;

-- Admin overview of the on-demand market.
create or replace function public.admin_instant_stats(p_campus_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'Not authorised' using errcode = '42501'; end if;
  if p_campus_id is not null and not public.admin_can_access_campus(p_campus_id) then raise exception 'Not authorised' using errcode = '42501'; end if;
  return jsonb_build_object(
    'drivers_online', (select count(*) from public.driver_availability a join public.profiles p on p.id = a.provider_id
       where a.is_online and a.updated_at > now() - make_interval(mins => public.setting_num('instant.location_stale_minutes')::int)
         and (p_campus_id is null or p.campus_id = p_campus_id) and public.admin_can_access_profile(p.id)),
    'searching', (select count(*) from public.instant_requests where status = 'searching' and expires_at > now()
       and (p_campus_id is null or campus_id = p_campus_id) and public.admin_can_access_profile(passenger_id)),
    'accepted_7d', (select count(*) from public.instant_requests where status = 'accepted' and created_at > now() - interval '7 days'
       and (p_campus_id is null or campus_id = p_campus_id) and public.admin_can_access_profile(passenger_id)),
    'expired_7d', (select count(*) from public.instant_requests where status = 'expired' and created_at > now() - interval '7 days'
       and (p_campus_id is null or campus_id = p_campus_id) and public.admin_can_access_profile(passenger_id)));
end $$;

-- ---------- RLS & grants ----------------------------------------------
alter table public.driver_availability enable row level security;
alter table public.instant_requests enable row level security;
revoke all on public.driver_availability, public.instant_requests from anon;

-- Providers see their own availability row; writes only via the functions above.
create policy driver_availability_own on public.driver_availability for select to authenticated
  using (provider_id = auth.uid() or public.admin_can_access_profile(provider_id));
-- Passengers see their own requests; the accepting provider sees the one they took.
create policy instant_requests_read on public.instant_requests for select to authenticated
  using (passenger_id = auth.uid() or accepted_by = auth.uid() or public.admin_can_access_profile(passenger_id));
grant select on public.driver_availability, public.instant_requests to authenticated;

revoke execute on function public._instant_quote(integer, text, float8, float8, float8, float8, numeric),
  public._provider_busy(uuid), public.expire_instant_requests(), public.tg_instant_settings_guard() from public, anon, authenticated;
grant execute on function public.tg_instant_settings_guard() to authenticated;
grant execute on function
  public.quote_instant_ride(integer, text, float8, float8, float8, float8, numeric),
  public.request_instant_ride(text, float8, float8, text, float8, float8, integer, text, public.payment_method, numeric, text, text, uuid),
  public.cancel_instant_request(uuid), public.cancel_instant_trip(uuid, text),
  public.set_driver_online(uuid, float8, float8), public.update_driver_location(float8, float8), public.set_driver_offline(),
  public.get_nearby_instant_requests(), public.accept_instant_request(uuid), public.admin_instant_stats(uuid),
  public.run_maintenance()
to authenticated;
grant execute on all functions in schema public to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.instant_requests;
  end if;
end $$;
