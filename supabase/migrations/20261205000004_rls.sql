-- =====================================================================
-- URS — Row Level Security and function privileges.
-- Principle: users read their own rows; cross-user reads go through
-- security-definer read models that return safe columns only. Writes to
-- anything that affects status, money or identity go through functions.
-- =====================================================================

do $$
declare t text;
begin
  foreach t in array array[
    'campuses','profiles','identity_secrets','user_roles','identity_documents','student_verifications',
    'staff_verifications','admin_settings','vehicle_categories','vehicle_fee_settings','vehicles','vehicle_documents',
    'payments','vehicle_registration_payments','rides','ride_stops','ride_requests','ride_passengers','ride_otps',
    'ride_locations','ride_messages','commissions','wallets','transactions','payout_requests','commission_disputes',
    'commission_settlement_items','ratings','complaints','emergency_contacts','sos_alerts','user_blocks',
    'notifications','audit_logs','saved_locations','recurring_commutes','places']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Anonymous visitors get nothing except active campuses (registration form).
revoke all on all tables in schema public from anon;
grant select on public.campuses to anon;

-- ---------- Reference data -------------------------------------------
create policy campuses_read on public.campuses for select to anon, authenticated using (is_active or public.is_admin());
create policy campuses_write on public.campuses for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy places_read on public.places for select to authenticated using (is_active or public.is_admin());
create policy places_write on public.places for all to authenticated
  using (public.is_super_admin() or (campus_id is not null and public.admin_can_access_campus(campus_id)))
  with check (public.is_super_admin() or (campus_id is not null and public.admin_can_access_campus(campus_id)));

create policy vehicle_categories_read on public.vehicle_categories for select to authenticated using (true);
create policy vehicle_categories_write on public.vehicle_categories for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create policy fee_settings_read on public.vehicle_fee_settings for select to authenticated using (true);

create policy settings_read on public.admin_settings for select to authenticated using (is_public or public.is_admin());

-- ---------- Identity -------------------------------------------------
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.admin_can_access_profile(id));
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- (no insert/delete policy: the server creates profiles after identity pre-checks)

-- identity_secrets: no policies at all → unreadable by any API user.

create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

create policy identity_documents_read on public.identity_documents for select to authenticated
  using (profile_id = auth.uid() or public.admin_can_access_profile(profile_id));

create policy student_verifications_read on public.student_verifications for select to authenticated
  using (profile_id = auth.uid() or public.admin_can_access_profile(profile_id));
create policy staff_verifications_read on public.staff_verifications for select to authenticated
  using (profile_id = auth.uid() or public.admin_can_access_profile(profile_id));

-- ---------- Vehicles -------------------------------------------------
create policy vehicles_read on public.vehicles for select to authenticated
  using (owner_id = auth.uid() or public.admin_can_access_profile(owner_id));
create policy vehicles_insert on public.vehicles for insert to authenticated
  with check (owner_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and account_status = 'active'));
create policy vehicles_update on public.vehicles for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy vehicles_delete_draft on public.vehicles for delete to authenticated
  using (owner_id = auth.uid() and status = 'draft');

create policy vehicle_documents_read on public.vehicle_documents for select to authenticated
  using (exists (select 1 from public.vehicles v where v.id = vehicle_id
                 and (v.owner_id = auth.uid() or public.admin_can_access_profile(v.owner_id))));
create policy vehicle_documents_insert on public.vehicle_documents for insert to authenticated
  with check (status = 'pending'
    and storage_path like auth.uid()::text || '/%'
    and exists (select 1 from public.vehicles v where v.id = vehicle_id and v.owner_id = auth.uid()
                and v.status in ('draft', 'payment_pending', 'rejected')));
create policy vehicle_documents_delete on public.vehicle_documents for delete to authenticated
  using (exists (select 1 from public.vehicles v where v.id = vehicle_id and v.owner_id = auth.uid()
                 and v.status in ('draft', 'payment_pending', 'rejected')));

create policy vrp_read on public.vehicle_registration_payments for select to authenticated
  using (payer_id = auth.uid() or public.admin_can_access_profile(payer_id));

-- ---------- Rides ----------------------------------------------------
create policy rides_read on public.rides for select to authenticated
  using (provider_id = auth.uid() or public.has_requested_ride(id) or public.is_admin());
create policy ride_stops_read on public.ride_stops for select to authenticated using (true);

create policy ride_requests_read on public.ride_requests for select to authenticated
  using (passenger_id = auth.uid() or public.is_ride_provider(ride_id) or public.is_admin());

create policy ride_passengers_read on public.ride_passengers for select to authenticated
  using (passenger_id = auth.uid() or public.is_ride_provider(ride_id) or public.is_admin());

-- OTPs: the passenger only (not the provider, not admins).
create policy ride_otps_read on public.ride_otps for select to authenticated using (passenger_id = auth.uid());

-- Live GPS: the provider writes while the ride is in progress; participants read.
create policy ride_locations_insert on public.ride_locations for insert to authenticated
  with check (recorded_by = auth.uid()
    and exists (select 1 from public.rides r where r.id = ride_id and r.provider_id = auth.uid() and r.status = 'in_progress'));
create policy ride_locations_read on public.ride_locations for select to authenticated
  using (public.is_admin() or public.is_ride_provider(ride_id)
    or (exists (select 1 from public.rides r where r.id = ride_id and r.status = 'in_progress')
        and exists (select 1 from public.ride_passengers t where t.ride_id = ride_locations.ride_id
                    and t.passenger_id = auth.uid() and t.status in ('confirmed', 'picked_up'))));

create policy ride_messages_read on public.ride_messages for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());
create policy ride_messages_insert on public.ride_messages for insert to authenticated
  with check (sender_id = auth.uid() and public.can_message(ride_id, recipient_id));

-- ---------- Money (read-only to users) --------------------------------
create policy payments_read on public.payments for select to authenticated
  using (payer_id = auth.uid() or payee_id = auth.uid() or public.admin_can_access_profile(payer_id));
create policy commissions_read on public.commissions for select to authenticated
  using (provider_id = auth.uid() or public.admin_can_access_profile(provider_id));
create policy wallets_read on public.wallets for select to authenticated
  using (profile_id = auth.uid() or public.admin_can_access_profile(profile_id));
create policy transactions_read on public.transactions for select to authenticated
  using (profile_id = auth.uid() or public.is_super_admin());
create policy payout_requests_read on public.payout_requests for select to authenticated
  using (provider_id = auth.uid() or public.admin_can_access_profile(provider_id));
create policy commission_disputes_read on public.commission_disputes for select to authenticated
  using (provider_id = auth.uid() or public.admin_can_access_profile(provider_id));
create policy csi_read on public.commission_settlement_items for select to authenticated
  using (exists (select 1 from public.payments p where p.id = payment_id
                 and (p.payer_id = auth.uid() or public.admin_can_access_profile(p.payer_id))));

-- ---------- Social / safety ------------------------------------------
create policy ratings_read on public.ratings for select to authenticated
  using (rater_id = auth.uid() or ratee_id = auth.uid() or public.is_admin());

create policy complaints_read on public.complaints for select to authenticated
  using (reporter_id = auth.uid() or public.admin_can_access_profile(reporter_id));
create policy complaints_insert on public.complaints for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'open' and assigned_to is null and resolution is null
    and (ride_id is null or public.is_ride_participant(ride_id) or public.has_requested_ride(ride_id)));

create policy emergency_contacts_own on public.emergency_contacts for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid()
    and (select count(*) from public.emergency_contacts where profile_id = auth.uid())
        < public.setting_num('safety.max_emergency_contacts'));

create policy sos_read on public.sos_alerts for select to authenticated
  using (raised_by = auth.uid() or public.admin_can_access_profile(raised_by));

create policy user_blocks_own on public.user_blocks for all to authenticated
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

create policy notifications_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy audit_logs_read on public.audit_logs for select to authenticated using (public.is_super_admin());

create policy saved_locations_own on public.saved_locations for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy recurring_commutes_own on public.recurring_commutes for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- Users may only flip read_at on notifications.
create or replace function public.tg_notifications_guard() returns trigger language plpgsql as $$
begin
  if public.is_privileged_context() then return new; end if;
  if new.user_id <> old.user_id or new.type <> old.type or new.title <> old.title or new.body <> old.body
     or new.data <> old.data or new.created_at <> old.created_at then
    raise exception 'Only read status can change' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger notifications_guard before update on public.notifications
  for each row execute function public.tg_notifications_guard();

-- Profile updates by users are restricted to these columns.
revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_path, preferred_language, campus_id, user_category) on public.profiles to authenticated;
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------- Function privileges --------------------------------------
-- Supabase grants EXECUTE on new functions to anon/authenticated by
-- default; lock everything down, then grant the user-facing API.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.is_privileged_context(), public.has_role(public.app_role), public.is_super_admin(), public.is_admin(),
  public.admin_can_access_campus(uuid), public.admin_can_access_profile(uuid),
  public.setting_value(text), public.setting_num(text), public.setting_text(text),
  public.is_ride_provider(uuid), public.is_ride_participant(uuid), public.has_requested_ride(uuid),
  public.can_message(uuid, uuid), public.is_blocked_between(uuid, uuid),
  public.haversine_km(float8, float8, float8, float8), public.point_segment_km(float8, float8, float8, float8, float8, float8),
  public.mask_plate(text), public.fuel_contribution(numeric, numeric, numeric, integer, numeric),
  public.bounded_distance_km(float8, float8, float8, float8, numeric), public.current_vehicle_fee(text),
  -- trigger functions (invoked as the calling role)
  public.tg_set_updated_at(), public.tg_immutable(), public.tg_profiles_guard(), public.tg_vehicles_guard(),
  public.tg_notifications_guard(), public.tg_transactions_wallet(), public.tg_profiles_bootstrap(), public.tg_audit_config(),
  -- user API
  public.submit_identity_verification(text, text, smallint),
  public.estimate_contribution(uuid, integer, float8, float8, float8, float8, numeric),
  public.create_vehicle_registration_payment(uuid, public.payment_method, text, text),
  public.resubmit_vehicle(uuid),
  public.publish_ride(uuid, text, float8, float8, text, float8, float8, text, timestamptz, integer, float8, float8, numeric, text, text, jsonb, boolean, uuid),
  public.update_ride(uuid, timestamptz, text, text, integer), public.cancel_ride(uuid, text),
  public.quote_booking(uuid, integer, float8, float8, float8, float8),
  public.request_booking(uuid, integer, text, text, float8, float8, float8, float8, public.payment_method, text),
  public.respond_booking(uuid, boolean, text), public.cancel_booking(uuid, text),
  public.start_ride(uuid), public.verify_pickup(uuid, text), public.complete_trip(uuid, text, boolean),
  public.mark_trip_paid_cash(uuid), public.mark_no_show(uuid), public.complete_ride(uuid),
  public.initiate_ride_payment(uuid, text), public.initiate_commission_settlement(uuid[], text),
  public.settle_commissions_from_wallet(uuid[]), public.open_commission_dispute(uuid, text, text),
  public.request_payout(numeric, text), public.submit_rating(uuid, smallint, text, boolean),
  public.raise_sos(uuid, float8, float8, text),
  public.search_rides(float8, float8, float8, float8, date, time, time, text, integer, numeric, uuid, numeric, integer),
  public.get_ride_detail(uuid), public.get_ride_requests_for_provider(uuid), public.get_my_bookings(),
  public.provider_dashboard_stats(), public.popular_destinations(uuid, integer), public.commute_suggestions(integer),
  -- admin API (each checks permissions internally)
  public.admin_review_identity(uuid, boolean, text), public.admin_review_licence(uuid, boolean, text),
  public.admin_set_account_status(uuid, public.account_status, text), public.admin_set_provider_status(uuid, boolean, text),
  public.admin_grant_role(uuid, public.app_role, uuid), public.admin_revoke_role(uuid),
  public.admin_update_setting(text, jsonb), public.admin_set_vehicle_fee(text, numeric),
  public.admin_review_vehicle(uuid, boolean, text), public.admin_set_vehicle_suspended(uuid, boolean, text),
  public.admin_verify_payment(uuid, boolean, text),
  public.admin_record_commission_settlement(uuid, uuid[], public.payment_method, text),
  public.admin_refund_payment(uuid, text), public.admin_resolve_dispute(uuid, boolean, text),
  public.admin_process_payout(uuid, boolean, text), public.admin_update_sos(uuid, public.sos_status),
  public.admin_update_complaint(uuid, public.complaint_status, text),
  public.admin_overview_stats(uuid), public.admin_timeseries(integer, uuid), public.enforce_commission_rules(),
  public.run_maintenance()
to authenticated;

-- Server-only (service role): identity pre-checks, duplicate flagging,
-- gateway confirmation. service_role bypasses RLS but still needs EXECUTE.
grant execute on all functions in schema public to service_role;

-- ---------- Realtime --------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications, public.ride_locations,
      public.ride_requests, public.ride_messages, public.sos_alerts, public.rides;
  end if;
end $$;
