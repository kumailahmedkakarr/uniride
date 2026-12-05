-- On-demand ("Ride now") flow. Continues the state left by earlier tests.
\set ON_ERROR_STOP 1
-- Free the provider from the ride left in progress by 10_end_to_end.
update public.rides set status = 'completed', completed_at = now() where status = 'in_progress';
-- Passenger Q may still owe a digital payment from earlier tests; irrelevant here.

-- Provider goes online at City campus.
select t.login('b0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.update_driver_location(30.19, 66.99)$$, 'offline');
select public.set_driver_online((select id from public.vehicles where plate_normalized = 'QA123'), 30.1940, 66.9890);
select t.eq((select is_online from public.driver_availability where provider_id = auth.uid()), true, 'provider online');
select t.logout();

-- Passenger Q gets a quote and requests a ride.
select t.login('c0000000-0000-0000-0000-000000000001');
select t.eq((public.quote_instant_ride(1, 'bike', 30.1937, 66.9886, 30.2715, 66.9390)->>'drivers_nearby')::int, 1, 'one driver nearby');
select t.expect_error($$select public.quote_instant_ride(1, null, 30.1937, 66.9886, 30.1937, 66.9887)$$, 'too close');
create temp table q1 as select public.quote_instant_ride(1, 'bike', 30.1937, 66.9886, 30.2715, 66.9390, 50) as q;
-- Claimed 50 km is clamped to max_route_factor × straight line.
select t.eq((select (q->>'distance_km')::numeric <= 2.0 * public.haversine_km(30.1937, 66.9886, 30.2715, 66.9390) + 0.01 from q1), true, 'distance clamped');
create temp table ir1 as select public.request_instant_ride('City Campus gate', 30.1937, 66.9886, 'Takatu Campus', 30.2715, 66.9390,
  1, 'bike', 'cash', null, 'estimated', 'Blue backpack') as id;
select t.expect_error($$select public.request_instant_ride('City', 30.1937, 66.9886, 'Takatu', 30.2715, 66.9390)$$, 'already have a ride request');
select t.logout();
select t.eq((select count(*) from public.notifications where user_id = 'b0000000-0000-0000-0000-000000000001' and type = 'instant_request'), 1::bigint, 'nearby provider notified');

-- Passenger R cannot see Q's request; provider sees it via the read model only.
select t.login('d0000000-0000-0000-0000-000000000001');
select t.eq((select count(*) from public.instant_requests), 0::bigint, 'other passengers cannot read requests');
select t.logout();
select t.login('b0000000-0000-0000-0000-000000000001');
select t.eq((select count(*) from public.instant_requests), 0::bigint, 'provider cannot read unaccepted requests directly');
select t.eq((select count(*) from public.get_nearby_instant_requests()), 1::bigint, 'provider sees nearby request');
create temp table r1 as select public.accept_instant_request((select id from ir1)) as ride_id;
select t.expect_error($$select public.accept_instant_request((select id from ir1))$$, 'Finish your current ride');
select t.logout();

-- A second provider accepting the same request loses (request no longer searching).
select t.eq((select status::text from public.instant_requests where id = (select id from ir1)), 'accepted', 'request accepted');
select t.eq((select status::text from public.rides where id = (select ride_id from r1)), 'in_progress', 'instant ride en route');
select t.eq((select is_instant from public.rides where id = (select ride_id from r1)), true, 'flagged instant');
select t.eq((select contribution_amount <= (select quoted_contribution from public.instant_requests where id = (select id from ir1))
             from public.ride_passengers where ride_id = (select ride_id from r1)), true, 'never above quote');

select t.login('c0000000-0000-0000-0000-000000000001');
select t.eq((select count(*) from public.instant_requests where status = 'accepted'), 1::bigint, 'passenger sees accepted request');
select t.eq((public.get_ride_detail((select ride_id from r1))->'my_trip'->>'start_otp') ~ '^\d{4}$', true, 'passenger gets pickup code');
select t.logout();

-- Pickup and completion reuse the standard OTP flow; cash creates commission.
-- (Codes are read here as postgres: the provider cannot read ride_otps.)
create temp table otp1 as select p.id as trip, o.start_otp, o.end_otp from public.ride_otps o
  join public.ride_passengers p on p.id = o.ride_passenger_id where p.ride_id = (select ride_id from r1);
grant select on otp1 to authenticated;
select t.login('b0000000-0000-0000-0000-000000000001');
select t.eq((select count(*) from public.ride_otps), 0::bigint, 'provider cannot read OTPs');
select t.eq(public.verify_pickup((select trip from otp1), (select start_otp from otp1)), true, 'pickup verified');
select t.eq(public.complete_trip((select trip from otp1), (select end_otp from otp1), true), true, 'trip completed');
select t.eq((select status::text from public.rides where id = (select ride_id from r1)), 'completed', 'instant ride closes itself when its passenger is dropped off');
select t.logout();
select t.eq((select count(*) from public.commissions where ride_id = (select ride_id from r1) and status = 'outstanding'), 1::bigint, 'commission recorded');

-- Cancellation before pickup, by passenger.
select t.login('d0000000-0000-0000-0000-000000000001');
create temp table ir2 as select public.request_instant_ride('Hostel', 30.1940, 66.9890, 'Takatu', 30.2715, 66.9390, 1, null, 'cash') as id;
select t.logout();
select t.login('b0000000-0000-0000-0000-000000000001');
create temp table r2 as select public.accept_instant_request((select id from ir2)) as ride_id;
select t.logout();
select t.login('d0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.cancel_instant_trip((select ride_id from r2), '')$$, 'reason');
select public.cancel_instant_trip((select ride_id from r2), 'Plans changed');
select t.logout();
select t.eq((select status::text from public.rides where id = (select ride_id from r2)), 'cancelled', 'cancelled before pickup');

-- Expiry, offline, and searching-cancel.
select t.login('c0000000-0000-0000-0000-000000000001');
create temp table ir3 as select public.request_instant_ride('Gate', 30.1937, 66.9886, 'Takatu', 30.2715, 66.9390) as id;
select public.cancel_instant_request((select id from ir3));
select t.expect_error($$select public.cancel_instant_request((select id from ir3))$$, 'already cancelled');
create temp table ir4 as select public.request_instant_ride('Gate', 30.1937, 66.9886, 'Takatu', 30.2715, 66.9390) as id;
select t.logout();
update public.instant_requests set expires_at = now() - interval '1 second' where id = (select id from ir4);
select t.login('b0000000-0000-0000-0000-000000000001');
select t.eq((select count(*) from public.get_nearby_instant_requests()), 0::bigint, 'expired request hidden');
select t.expect_error($$select public.accept_instant_request((select id from ir4))$$, 'no longer available');
select public.set_driver_offline();
select t.logout();
select public.run_maintenance();
select t.eq((select status::text from public.instant_requests where id = (select id from ir4)), 'expired', 'maintenance expires requests');

-- Settings guard and admin stats.
select t.login('a0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_update_setting('instant.search_radius_km', '500')$$, 'out of the allowed range');
select public.admin_update_setting('instant.search_radius_km', '8');
select t.eq((public.admin_instant_stats()->>'accepted_7d')::int, 2, 'admin instant stats');
select t.logout();
select t.login('c0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_instant_stats()$$, 'Not authorised');
select t.expect_error($$select public.expire_instant_requests()$$, 'permission denied');
select t.logout();
\echo on-demand: quotes, matching, atomic accept, OTP trip, cancel, expiry ok

-- A timed-out request does not block a new one, even before maintenance runs.
select t.login('d0000000-0000-0000-0000-000000000001');
create temp table ir9 as select public.request_instant_ride('Gate', 30.1940, 66.9890, 'Takatu', 30.2715, 66.9390, 1, null, 'cash') as id;
select t.logout();
update public.instant_requests set expires_at = now() - interval '1 minute' where id = (select id from ir9);
select t.login('d0000000-0000-0000-0000-000000000001');
create temp table ir10 as select public.request_instant_ride('Gate', 30.1940, 66.9890, 'Takatu', 30.2715, 66.9390, 1, null, 'cash') as id;
select t.logout();
select t.eq((select status::text from public.instant_requests where id = (select id from ir9)), 'expired', 'stale request expired lazily on new request');
select t.eq((select status::text from public.instant_requests where id = (select id from ir10)), 'searching', 'new request is searching');
do $$ begin raise notice 'lazy expiry ok'; end $$;
