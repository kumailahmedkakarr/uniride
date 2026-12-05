-- End-to-end behaviour tests for the URS database layer.
-- Runs as postgres; switches into the `authenticated` role with JWT
-- claims to exercise RLS exactly as PostgREST would.
\set ON_ERROR_STOP 1
create schema t;
grant usage on schema t to authenticated;

create function t.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, false);
  set role authenticated;
end $$;
create function t.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', false);
end $$;
create function t.expect_error(p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike '%' || p_pattern || '%' then return; end if;
    raise exception 'Expected error like "%" but got "%" for: %', p_pattern, sqlerrm, p_sql;
  end;
  raise exception 'Expected error like "%" but statement succeeded: %', p_pattern, p_sql;
end $$;
create function t.eq(a anycompatible, b anycompatible, msg text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'ASSERT FAILED: % (got %, expected %)', msg, a, b; end if;
end $$;
grant execute on all functions in schema t to authenticated;

-- ---------------------------------------------------------------- users
-- admin=a…1 provider=b…1 passengerQ=c…1 passengerR=d…1 campusAdmin(Takatu)=e…1
insert into auth.users(id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'admin@buitems.edu.pk'),
  ('b0000000-0000-0000-0000-000000000001', 'provider@buitems.edu.pk'),
  ('c0000000-0000-0000-0000-000000000001', 'q@buitems.edu.pk'),
  ('d0000000-0000-0000-0000-000000000001', 'r@buitems.edu.pk'),
  ('e0000000-0000-0000-0000-000000000001', 'takatu-admin@buitems.edu.pk'),
  ('f0000000-0000-0000-0000-000000000001', 'dup@buitems.edu.pk');

insert into public.profiles(id, full_name, email, phone, user_category, campus_id, university_id_number, cms_hmac, cnic_masked)
select x.id::uuid, x.n, x.e, '03001234567', x.cat::public.user_category, c.id, x.cms, 'cms-' || x.cms, '54400-*******-1'
from (values
  ('a0000000-0000-0000-0000-000000000001', 'Admin User', 'admin@buitems.edu.pk', 'staff', 'E-1', 'BUITEMS-CITY'),
  ('b0000000-0000-0000-0000-000000000001', 'Provider Khan', 'provider@buitems.edu.pk', 'student', '50001', 'BUITEMS-CITY'),
  ('c0000000-0000-0000-0000-000000000001', 'Passenger Q', 'q@buitems.edu.pk', 'student', '50002', 'BUITEMS-CITY'),
  ('d0000000-0000-0000-0000-000000000001', 'Passenger R', 'r@buitems.edu.pk', 'staff', 'E-2', 'BUITEMS-CITY'),
  ('e0000000-0000-0000-0000-000000000001', 'Takatu Admin', 'takatu-admin@buitems.edu.pk', 'staff', 'E-3', 'BUITEMS-TAKATU')
) x(id, n, e, cat, cms, campus) join public.campuses c on c.code = x.campus;
insert into public.identity_secrets(profile_id, cnic_hmac, cnic_ciphertext)
select id, 'cnic-' || university_id_number, 'ciphertext' from public.profiles;
insert into public.user_roles(user_id, role) values ('a0000000-0000-0000-0000-000000000001', 'super_admin');
insert into public.user_roles(user_id, role, campus_id)
select 'e0000000-0000-0000-0000-000000000001', 'campus_admin', id from public.campuses where code = 'BUITEMS-TAKATU';

select t.eq((select count(*) from public.wallets), 5::bigint, 'wallets bootstrapped');
select t.eq((select count(*) from public.user_roles where role = 'passenger'), 5::bigint, 'passenger role bootstrapped');

-- ------------------------------------------------------- identity checks
select t.eq(public.identity_precheck('cnic-new', 'cms-new'), 'ok', 'fresh identity ok');
select t.eq(public.identity_precheck('cnic-50002', 'cms-other'), 'duplicate_pending', 'pending duplicate CNIC is flagged');

-- users upload ID docs (rows are written by the server after upload)
insert into public.identity_documents(profile_id, doc_type, bucket, storage_path)
select p.id, d.t::public.identity_doc_type, 'identity-documents', p.id || '/' || d.t || '.jpg'
from public.profiles p cross join (values ('cnic_front'), ('cnic_back')) d(t)
union all
select p.id, (case when p.user_category = 'student' then 'student_card' else 'staff_card' end)::public.identity_doc_type,
       'identity-documents', p.id || '/card.jpg' from public.profiles p;
insert into public.identity_documents(profile_id, doc_type, bucket, storage_path, doc_number_hmac)
values ('b0000000-0000-0000-0000-000000000001', 'driving_licence', 'driving-licenses',
        'b0000000-0000-0000-0000-000000000001/licence.jpg', 'lic-1');

select t.login('b0000000-0000-0000-0000-000000000001');
select t.expect_error($$update public.profiles set verification_status = 'verified' where id = auth.uid()$$, 'permission denied');
select t.expect_error($$update public.profiles set account_status = 'active' where id = auth.uid()$$, 'permission denied');
select public.submit_identity_verification('Computer Science', 'BSCS', 5::smallint);
select t.expect_error($$select public.admin_review_identity('c0000000-0000-0000-0000-000000000001', true, null)$$, 'Not authorised');
select t.eq((select count(*) from public.profiles), 1::bigint, 'user sees only own profile');
select t.eq((select count(*) from public.identity_secrets), 0::bigint, 'identity secrets invisible');
select t.logout();
\echo identity: user guards ok

-- passengers submit; admin approves everyone; campus admin is scoped
do $$ declare u uuid; begin
  foreach u in array array['c0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001']::uuid[] loop
    perform t.login(u); perform public.submit_identity_verification('Dept', 'Program'); perform t.logout();
  end loop;
end $$;

select t.login('e0000000-0000-0000-0000-000000000001');  -- Takatu admin vs City user
select t.expect_error($$select public.admin_review_identity('b0000000-0000-0000-0000-000000000001', true)$$, 'Not authorised');
select t.expect_error($$select public.admin_overview_stats(null)$$, 'Campus admins must choose');
select t.eq((select count(*) from public.profiles), 1::bigint, 'campus admin sees only own campus users');
select t.logout();

select t.login('a0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_review_identity('b0000000-0000-0000-0000-000000000001', false, '')$$, 'reason is required');
select public.admin_review_identity('b0000000-0000-0000-0000-000000000001', true, null);
select public.admin_review_identity('c0000000-0000-0000-0000-000000000001', true, null);
select public.admin_review_identity('d0000000-0000-0000-0000-000000000001', true, null);
select public.admin_review_licence('b0000000-0000-0000-0000-000000000001', true, 'ok');
select t.eq((select count(*) from public.profiles), 5::bigint, 'super admin sees all');
select t.logout();

-- a second account re-using a verified CMS id cannot be verified
insert into public.profiles(id, full_name, email, phone, user_category, campus_id, university_id_number, cms_hmac, cnic_masked, verification_status)
select 'f0000000-0000-0000-0000-000000000001', 'Duplicate Person', 'dup@buitems.edu.pk', '03001234567', 'student', id, '50002',
       'cms-50002', 'x', 'pending' from public.campuses where code = 'BUITEMS-CITY';
insert into public.identity_secrets(profile_id, cnic_hmac, cnic_ciphertext) values ('f0000000-0000-0000-0000-000000000001', 'cnic-zzz', 'c');
select t.eq(public.identity_precheck('cnic-zzz', 'cms-50002'), 'blocked_verified', 'verified CMS blocks re-registration');
select t.eq(public._flag_duplicates('f0000000-0000-0000-0000-000000000001') >= 2, true, 'duplicates flagged');
select t.login('a0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_review_identity('f0000000-0000-0000-0000-000000000001', true)$$, 'Another verified account');
-- suspended identities cannot come back through a new account
select public.admin_set_account_status('f0000000-0000-0000-0000-000000000001', 'suspended', 'Duplicate identity');
select t.logout();
select t.eq(public.identity_precheck('cnic-zzz', 'cms-new2'), 'blocked_suspended', 'suspended CNIC blocks re-registration');
\echo identity: verification, duplicates and suspension ok

-- --------------------------------------------------------- vehicles
select t.login('b0000000-0000-0000-0000-000000000001');
insert into public.vehicles(owner_id, category_code, plate_number, make, model, model_year, color, passenger_capacity, ownership_status, status)
values (auth.uid(), 'bike', 'QA-123', 'Honda', 'CD 70', 2022, 'Red', 1, 'owned', 'approved');
select t.eq((select status::text from public.vehicles where plate_normalized = 'QA123'), 'draft', 'insert forces draft status');
select t.expect_error($$update public.vehicles set status = 'approved'$$, 'review process');
select t.expect_error($$select public.create_vehicle_registration_payment((select id from public.vehicles limit 1), 'digital', 'sandbox')$$, 'Upload the vehicle photo');
insert into public.vehicle_documents(vehicle_id, doc_type, bucket, storage_path)
select id, 'vehicle_photo', 'vehicle-photos', auth.uid() || '/bike.jpg' from public.vehicles;
insert into public.vehicle_documents(vehicle_id, doc_type, bucket, storage_path)
select id, 'registration_book', 'vehicle-documents', auth.uid() || '/book.pdf' from public.vehicles;
select t.expect_error($$select public.create_vehicle_registration_payment((select id from public.vehicles limit 1), 'digital', 'easypaisa')$$, 'not activated');
select t.eq((public.create_vehicle_registration_payment((select id from public.vehicles limit 1), 'digital', 'sandbox')->>'amount')::numeric,
            300::numeric, 'bike fee is Rs. 300');
select t.logout();

select t.login('c0000000-0000-0000-0000-000000000001');
select t.expect_error($$insert into public.vehicles(owner_id, category_code, plate_number, make, model, model_year, color, passenger_capacity, ownership_status)
  values (auth.uid(), 'bike', 'qa 123', 'Honda', 'CD70', 2020, 'Black', 1, 'owned')$$, 'vehicles_plate_unique');
select t.eq((select count(*) from public.vehicles), 0::bigint, 'cannot see other users vehicles');
select t.logout();

select t.login('a0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_review_vehicle((select id from public.vehicles where plate_normalized='QA123'), true)$$, 'not under review');
select public.admin_set_vehicle_fee('bike', 500);
select t.logout();

-- gateway webhook (server / service role) confirms the payment; replay is idempotent
select t.eq(public.confirm_gateway_payment(p.id, 'sandbox', 'SBX-1', 300, '{}'), 'succeeded', 'payment confirmed')
from public.payments p where purpose = 'vehicle_registration';
select t.eq(public.confirm_gateway_payment(p.id, 'sandbox', 'SBX-1', 300, '{}'), 'already_succeeded', 'webhook replay idempotent')
from public.payments p where purpose = 'vehicle_registration';
select t.eq((select fee_amount from public.vehicle_registration_payments where status = 'succeeded'), 300::numeric,
            'fee change does not alter paid registration');
select t.eq((select status::text from public.vehicles where plate_normalized = 'QA123'), 'under_review', 'paid vehicle under review');

select t.login('a0000000-0000-0000-0000-000000000001');
select public.admin_review_vehicle((select id from public.vehicles where plate_normalized = 'QA123'), true);
select t.logout();
select t.eq((select provider_status::text from public.profiles where id = 'b0000000-0000-0000-0000-000000000001'), 'active', 'provider activated');
\echo vehicles: registration, unique plates, fee snapshot ok

-- ------------------------------------------------- contribution engine
select t.eq((select row(total_fuel_cost, per_seat_contribution, commission_per_seat, net_per_seat)::text
             from public.fuel_contribution(20, 40, 280, 1, 10)), '(140.00,70.00,7.00,63.00)', 'spec example 20km/40kmpl/280/10%');

-- ----------------------------------------------------------- publish
select t.login('c0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.publish_ride((select id from public.vehicles limit 1), 'A', 30.19, 66.98, 'B', 30.27, 66.93, 'Gate', now() + interval '1 hour', 1)$$, 'licence');
select t.logout();

select t.login('b0000000-0000-0000-0000-000000000001');
-- inflated distance is clamped to straight-line × max_route_factor
select t.eq((public.estimate_contribution((select id from public.vehicles limit 1), 1, 30.1937, 66.9886, 30.2715, 66.9390, 500)->>'distance_km')::numeric < 25,
            true, 'distance bounded');
create temp table ride1 as
select public.publish_ride((select id from public.vehicles limit 1), 'City Campus', 30.1937, 66.9886, 'Takatu Campus', 30.2715, 66.9390,
  'Main Gate', now() + interval '20 minutes', 1, p_distance_km => 15) as id;
select t.eq((select per_seat_contribution from public.rides where id = (select id from ride1)), 52.50, '15km bike, 1 seat => Rs 52.50');
select t.expect_error($$select public.publish_ride((select id from public.vehicles limit 1), 'X', 30.19, 66.98, 'Y', 30.27, 66.93, 'G', now() + interval '30 minutes', 1)$$, 'within an hour');
select t.logout();
\echo rides: publishing and fuel engine ok

-- ----------------------------------------------------------- booking
select t.login('c0000000-0000-0000-0000-000000000001');
select t.eq((select count(*) from public.search_rides(p_dest_lat => 30.2715, p_dest_lng => 66.9390)), 1::bigint, 'search finds exact match');
select t.eq((select match_type from public.search_rides(p_dest_lat => 30.2715, p_dest_lng => 66.9390)), 'exact', 'exact match type');
select t.eq((select match_type from public.search_rides(p_dest_lat => 30.2326, p_dest_lng => 66.9638)), 'intermediate', 'midpoint is intermediate');
select t.eq((select count(*) from public.search_rides(p_dest_lat => 30.10, p_dest_lng => 67.10)), 0::bigint, 'far destination excluded');
select t.eq((select plate_masked from public.search_rides()) <> 'QA123', true, 'plate masked in search');
create temp table rq_q as select public.request_booking((select id from ride1), 1, 'Main Gate', 'Takatu Campus') as id;
grant select on rq_q to authenticated;
select t.expect_error($$select public.request_booking((select id from ride1), 1, 'Main Gate', 'Takatu')$$, 'already have an active booking');
select t.logout();

select t.login('d0000000-0000-0000-0000-000000000001');
create temp table rq_r as select public.request_booking((select id from ride1), 1, 'Main Gate', 'Takatu Campus', p_payment_method => 'digital') as id;
select t.logout();

select t.login('b0000000-0000-0000-0000-000000000001');
select t.eq((select count(*) from public.get_ride_requests_for_provider((select id from ride1))), 2::bigint, 'provider sees requests');
select t.eq((select count(*) from public.get_ride_requests_for_provider((select id from ride1)) where passenger_phone is not null), 0::bigint,
            'passenger phone hidden before acceptance');
select public.respond_booking((select id from rq_q), true, 'See you at the gate');
select t.expect_error($$select public.respond_booking((select id from rq_r), true)$$, 'already rejected');
select t.eq((select seats_available from public.rides where id = (select id from ride1)), 0::smallint, 'seat reserved atomically');
select t.eq((select count(*) from public.ride_otps), 0::bigint, 'provider cannot read passenger OTPs');
select t.logout();

select t.login('c0000000-0000-0000-0000-000000000001');
select t.eq((select count(*) from public.ride_otps), 1::bigint, 'passenger reads own OTP');
select t.eq((public.get_ride_detail((select id from ride1))->'vehicle'->>'plate'), 'QA-123', 'confirmed passenger sees full plate');
select t.logout();
\echo booking: matching, duplicates, overbooking, OTP privacy ok

-- ------------------------------------------------- trip with OTP + cash
select t.login('b0000000-0000-0000-0000-000000000001');
select public.start_ride((select id from ride1));
select t.eq(public.verify_pickup((select id from public.ride_passengers limit 1), '99999'), false, 'wrong OTP rejected');
select t.logout();
select t.eq((select failed_attempts from public.ride_otps), 1::smallint, 'failed attempt persisted');
create temp table t_otp as select ride_passenger_id as trip, start_otp, end_otp from public.ride_otps;
grant select on t_otp to authenticated;
select t.login('b0000000-0000-0000-0000-000000000001');
select t.eq(public.verify_pickup(trip, start_otp), true, 'pickup verified') from t_otp;
select t.expect_error($$select public.complete_trip((select trip from t_otp), (select end_otp from t_otp), false)$$, 'cash contribution was collected');
select t.eq(public.complete_trip(trip, end_otp, true), true, 'trip completed with end OTP') from t_otp;
select public.complete_ride((select id from ride1));
select t.eq((select commission_amount from public.commissions), 5.25, '10% commission liability on Rs 52.50');
select t.eq((select status::text from public.commissions), 'outstanding', 'cash commission outstanding');
select t.eq((public.provider_dashboard_stats()->>'commission_outstanding')::numeric, 5.25, 'dashboard outstanding');
update public.commissions set status = 'settled';  -- RLS: affects 0 rows
select t.eq((select count(*) from public.commissions where status = 'outstanding'), 1::bigint, 'provider cannot settle own commission');
select t.expect_error($$insert into public.transactions(profile_id, account, amount, entry_type, description)
  values (auth.uid(), 'provider_wallet', 1000, 'x', 'free money')$$, 'row-level security');
select t.logout();
select t.expect_error($$update public.transactions set amount = 0$$, 'append-only');
select t.expect_error($$delete from public.audit_logs$$, 'append-only');
select t.eq((select sum(amount) from public.transactions where account = 'provider_commission_payable'), 5.25, 'ledger liability');
\echo trip: OTP lifecycle, cash commission ledger, immutability ok

-- ------------------------------------------------- ratings
select t.login('c0000000-0000-0000-0000-000000000001');
select public.submit_rating((select trip from t_otp), 5::smallint, 'Safe rider, helmet provided', true);
select t.expect_error($$select public.submit_rating((select trip from t_otp), 4::smallint)$$, 'already rated');
select t.logout();
select t.eq((select rating_avg from public.profiles where id = 'b0000000-0000-0000-0000-000000000001'), 5.00, 'rating aggregated');

-- ------------------------------------------- overdue → suspension → settlement
update public.commissions set due_at = now() - interval '30 days';
select t.eq((public.enforce_commission_rules()->>'suspended')::int, 1, 'overdue provider suspended');
select t.eq((select provider_status::text from public.profiles where id = 'b0000000-0000-0000-0000-000000000001'), 'suspended_dues', 'status suspended_dues');
select t.login('b0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.publish_ride((select id from public.vehicles limit 1), 'A', 30.1937, 66.9886, 'B', 30.2715, 66.9390, 'G', now() + interval '3 hours', 1)$$, 'overdue commission');
-- dispute pauses enforcement and lifts the suspension while under review
select public.open_commission_dispute((select id from public.commissions), 'I already paid this commission in cash at the office');
select t.eq((select provider_status::text from public.profiles where id = auth.uid()), 'active', 'disputed amount does not keep suspension');
select t.logout();
select t.login('a0000000-0000-0000-0000-000000000001');
select public.admin_resolve_dispute((select id from public.commission_disputes), false, 'No receipt on record');
select t.logout();
update public.commissions set due_at = now() - interval '30 days';
select public.enforce_commission_rules();
select t.eq((select provider_status::text from public.profiles where id = 'b0000000-0000-0000-0000-000000000001'), 'suspended_dues', 're-suspended after rejected dispute');
select t.login('a0000000-0000-0000-0000-000000000001');
select public.admin_record_commission_settlement('b0000000-0000-0000-0000-000000000001',
  array(select id from public.commissions), 'cash', 'Receipt #1001');
select t.logout();
select t.eq((select provider_status::text from public.profiles where id = 'b0000000-0000-0000-0000-000000000001'), 'active', 'auto-reactivated after settlement');
select t.eq((select coalesce(sum(amount), 0) from public.transactions where account = 'provider_commission_payable'), 0::numeric, 'liability cleared');
select t.eq((select sum(amount) from public.transactions where account = 'platform_commission'), 5.25, 'platform commission recognised');
\echo commission: reminders, suspension, dispute, settlement, reactivation ok

-- ------------------------------------------------- digital ride payment
select t.login('b0000000-0000-0000-0000-000000000001');
create temp table ride2 as
select public.publish_ride((select id from public.vehicles limit 1), 'City Campus', 30.1937, 66.9886, 'Takatu Campus', 30.2715, 66.9390,
  'Main Gate', now() + interval '3 hours', 1, p_distance_km => 19) as id;
select t.logout();
update public.vehicles set mileage_kmpl = null;
select t.login('d0000000-0000-0000-0000-000000000001');
create temp table rq2 as select public.request_booking((select id from ride2), 1, 'Main Gate', 'Takatu Campus', p_payment_method => 'digital') as id;
select t.logout();
select t.login('b0000000-0000-0000-0000-000000000001');
select public.respond_booking((select id from rq2), true);
select t.logout();
update public.rides set departure_at = now() + interval '5 minutes' where id = (select id from ride2);
create temp table t_otp2 as select o.ride_passenger_id as trip, o.start_otp, o.end_otp from public.ride_otps o
  join public.ride_passengers p on p.id = o.ride_passenger_id where p.ride_id = (select id from ride2);
grant select on t_otp2 to authenticated;
select t.login('b0000000-0000-0000-0000-000000000001');
select public.start_ride((select id from ride2));
select public.verify_pickup(trip, start_otp) from t_otp2;
select public.complete_trip(trip, end_otp) from t_otp2;
select t.logout();
select t.login('d0000000-0000-0000-0000-000000000001');
create temp table pay2 as select public.initiate_ride_payment((select trip from t_otp2), 'sandbox') as j;
select t.eq((select (j->>'amount')::numeric from pay2), 66.50, 'digital contribution 19km/40kmpl/280 shared by 2 = Rs 66.50');
select t.logout();
select t.eq(public.confirm_gateway_payment((j->>'payment_id')::uuid, 'sandbox', 'SBX-2', 60, '{}'), 'amount_mismatch', 'amount tampering rejected') from pay2;
select t.login('d0000000-0000-0000-0000-000000000001');
create temp table pay3 as select public.initiate_ride_payment((select trip from t_otp2), 'sandbox') as j;
select t.logout();
select public.confirm_gateway_payment((j->>'payment_id')::uuid, 'sandbox', 'SBX-3', 66.50, '{}') from pay3;
select t.eq((select balance from public.wallets where profile_id = 'b0000000-0000-0000-0000-000000000001'), 59.85, 'wallet credited net (66.50 - 10%)');
select t.eq((select status::text from public.commissions where collection = 'digital_deducted'), 'settled', 'digital commission deducted');
select t.login('a0000000-0000-0000-0000-000000000001');
select public.admin_refund_payment((j->>'payment_id')::uuid, 'Trip dispute') from pay3;
select t.logout();
select t.eq((select balance from public.wallets where profile_id = 'b0000000-0000-0000-0000-000000000001'), 0.00, 'refund reverses wallet');
\echo payments: digital settlement, tampering, refund ok

-- ------------------------------------------------- storage policies
insert into storage.objects(bucket_id, name) values ('identity-documents', 'seed/x.jpg');
select t.login('c0000000-0000-0000-0000-000000000001');
insert into storage.objects(bucket_id, name, owner) values ('identity-documents', 'c0000000-0000-0000-0000-000000000001/front.jpg', auth.uid());
select t.expect_error($$insert into storage.objects(bucket_id, name) values ('identity-documents', 'b0000000-0000-0000-0000-000000000001/front.jpg')$$, 'row-level security');
select t.expect_error($$insert into storage.objects(bucket_id, name) values ('identity-documents', 'c0000000-0000-0000-0000-000000000001/../x.sh')$$, 'row-level security');
select t.eq((select count(*) from storage.objects), 1::bigint, 'user sees only own files');
delete from storage.objects where bucket_id = 'identity-documents';  -- RLS: 0 rows
select t.logout();
select t.eq((select count(*) from storage.objects where bucket_id = 'identity-documents'), 2::bigint, 'identity evidence not deletable');
select t.eq((select bool_or(public) from storage.buckets), false, 'all buckets private');

-- ------------------------------------------------- admin settings + stats
select t.login('a0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_update_setting('commission.rate_percent', '95')$$, 'out of the allowed range');
select t.expect_error($$select public.admin_update_setting('payments.mode', '"production"')$$, 'sandbox or live');
select public.admin_update_setting('commission.rate_percent', '8');
select t.eq((public.admin_overview_stats()->>'completed_rides')::int, 1, 'overview stats live');
select t.eq((public.admin_overview_stats()->>'active_rides')::int, 1, 'in-progress ride counted active');
select t.eq((select count(*) from public.admin_timeseries(7)), 7::bigint, 'timeseries days');
select t.logout();
select t.login('c0000000-0000-0000-0000-000000000001');
select t.expect_error($$select public.admin_update_setting('commission.rate_percent', '0')$$, 'Super admin');
select t.expect_error($$select public.admin_overview_stats()$$, 'Admin only');
select t.eq((select count(*) from public.audit_logs), 0::bigint, 'audit log hidden from users');
select t.expect_error($$select public.identity_precheck('a', 'b')$$, 'permission denied');
select t.expect_error($$select public._apply_payment_success(gen_random_uuid())$$, 'permission denied');
select t.expect_error($$select public.confirm_gateway_payment(gen_random_uuid(), 'sandbox', 'x', 1)$$, 'permission denied');
select t.logout();
\echo admin: settings validation, stats, privilege boundaries ok
