-- =====================================================================
-- URS — core functions: auth helpers, settings, guards, audit,
-- notifications, identity verification and administration.
--
-- Convention: every SECURITY DEFINER function pins search_path and
-- performs its own authorisation check. Functions prefixed with "_" are
-- internal and have EXECUTE revoked from anon/authenticated at the end
-- of 000003.
-- =====================================================================

-- ---------- Auth helpers --------------------------------------------
-- True when running as server/owner code (service role, definer function,
-- migrations) rather than as an end user through PostgREST.
create or replace function public.is_privileged_context() returns boolean
language sql stable as $$
  select current_user not in ('authenticated', 'anon');
$$;

create or replace function public.has_role(p_role public.app_role) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = p_role);
$$;

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.has_role('super_admin');
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.user_roles
                 where user_id = auth.uid() and role in ('super_admin', 'campus_admin'));
$$;

create or replace function public.admin_can_access_campus(p_campus uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_super_admin()
      or exists (select 1 from public.user_roles
                 where user_id = auth.uid() and role = 'campus_admin' and campus_id = p_campus);
$$;

create or replace function public.admin_can_access_profile(p_profile uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select public.is_super_admin()
      or exists (select 1 from public.profiles p
                 join public.user_roles r on r.campus_id = p.campus_id
                 where p.id = p_profile and r.user_id = auth.uid() and r.role = 'campus_admin');
$$;

create or replace function public._require_admin_for_profile(p_profile uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.admin_can_access_profile(p_profile) then
    raise exception 'Not authorised for this user' using errcode = '42501';
  end if;
end $$;

create or replace function public._require_super_admin() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_super_admin() then
    raise exception 'Super admin permission required' using errcode = '42501';
  end if;
end $$;

-- ---------- Settings -------------------------------------------------
create or replace function public.setting_value(p_key text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select value from public.admin_settings where key = p_key;
$$;

create or replace function public.setting_num(p_key text) returns numeric
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  select value into v from public.admin_settings where key = p_key;
  if v is null then raise exception 'Missing setting %', p_key; end if;
  return (v #>> '{}')::numeric;
end $$;

create or replace function public.setting_text(p_key text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select value #>> '{}' from public.admin_settings where key = p_key;
$$;

-- ---------- Audit + notifications -----------------------------------
create or replace function public._audit(p_action text, p_entity text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

create or replace function public._notify(p_user uuid, p_type text, p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.notifications(user_id, type, title, body, data)
  values (p_user, p_type, p_title, p_body, coalesce(p_data, '{}'::jsonb));
$$;

create or replace function public._notify_admins(p_campus uuid, p_type text, p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.notifications(user_id, type, title, body, data)
  select distinct r.user_id, p_type, p_title, p_body, coalesce(p_data, '{}'::jsonb)
  from public.user_roles r
  where r.role = 'super_admin' or (r.role = 'campus_admin' and r.campus_id = p_campus);
$$;

-- Generic audit trigger for admin-managed configuration tables.
create or replace function public.tg_audit_config() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._audit(lower(tg_op), tg_table_name,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
             (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'code'),
    jsonb_build_object('old', case when tg_op <> 'INSERT' then to_jsonb(old) end,
                       'new', case when tg_op <> 'DELETE' then to_jsonb(new) end));
  return coalesce(new, old);
end $$;

create trigger campuses_audit after insert or update or delete on public.campuses
  for each row execute function public.tg_audit_config();
create trigger vehicle_categories_audit after insert or update or delete on public.vehicle_categories
  for each row execute function public.tg_audit_config();
create trigger places_audit after insert or update or delete on public.places
  for each row execute function public.tg_audit_config();

-- ---------- Column guards (defence in depth on top of RLS) ----------
create or replace function public.tg_profiles_guard() returns trigger
language plpgsql as $$
begin
  if public.is_privileged_context() then return new; end if;
  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.verification_status is distinct from old.verification_status
     or new.verification_notes is distinct from old.verification_notes
     or new.licence_status is distinct from old.licence_status
     or new.account_status is distinct from old.account_status
     or new.provider_status is distinct from old.provider_status
     or new.suspension_reason is distinct from old.suspension_reason
     or new.duplicate_flag is distinct from old.duplicate_flag
     or new.cms_hmac is distinct from old.cms_hmac
     or new.verified_cms_hmac is distinct from old.verified_cms_hmac
     or new.cnic_masked is distinct from old.cnic_masked
     or new.rating_avg is distinct from old.rating_avg
     or new.rating_count is distinct from old.rating_count then
    raise exception 'You cannot change protected profile fields' using errcode = '42501';
  end if;
  -- Identity fields are frozen once submitted for / granted verification.
  if old.verification_status in ('pending', 'verified')
     and (new.full_name is distinct from old.full_name
          or new.user_category is distinct from old.user_category
          or new.campus_id is distinct from old.campus_id
          or new.university_id_number is distinct from old.university_id_number) then
    raise exception 'Verified identity details require re-verification by an administrator' using errcode = '42501';
  end if;
  if new.university_id_number is distinct from old.university_id_number then
    raise exception 'University ID can only be changed through re-verification' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.tg_profiles_guard();

create or replace function public.tg_vehicles_guard() returns trigger
language plpgsql as $$
begin
  if public.is_privileged_context() then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'draft';
    new.reviewed_by := null; new.reviewed_at := null; new.approved_at := null; new.rejection_reason := null;
    return new;
  end if;
  if new.owner_id is distinct from old.owner_id
     or new.status is distinct from old.status
     or new.reviewed_by is distinct from old.reviewed_by
     or new.reviewed_at is distinct from old.reviewed_at
     or new.approved_at is distinct from old.approved_at
     or new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'Vehicle status can only change through the review process' using errcode = '42501';
  end if;
  if old.status not in ('draft', 'payment_pending', 'rejected') then
    raise exception 'Vehicle details are locked while under review or approved' using errcode = '42501';
  end if;
  if new.category_code is distinct from old.category_code and old.status <> 'draft' then
    raise exception 'Vehicle category cannot change after payment has started' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger vehicles_guard before insert or update on public.vehicles
  for each row execute function public.tg_vehicles_guard();

-- Wallet balance cache maintained from the immutable ledger.
create or replace function public.tg_transactions_wallet() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.account = 'provider_wallet' then
    insert into public.wallets(profile_id, balance, updated_at)
    values (new.profile_id, new.amount, now())
    on conflict (profile_id) do update
      set balance = public.wallets.balance + excluded.balance, updated_at = now();
  end if;
  return new;
end $$;
create trigger transactions_wallet after insert on public.transactions
  for each row execute function public.tg_transactions_wallet();

create or replace function public._ledger(p_profile uuid, p_account public.ledger_account, p_amount numeric,
  p_type text, p_desc text, p_payment uuid default null, p_commission uuid default null, p_trip uuid default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_amount = 0 then return; end if;
  insert into public.transactions(profile_id, account, amount, entry_type, description,
                                  payment_id, commission_id, ride_passenger_id, created_by)
  values (p_profile, p_account, round(p_amount, 2), p_type, p_desc, p_payment, p_commission, p_trip, auth.uid());
end $$;

-- ---------- New user bootstrap --------------------------------------
-- Profiles are created by the server (service role) after identity
-- pre-checks; this trigger gives every profile a wallet and passenger role.
create or replace function public.tg_profiles_bootstrap() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.wallets(profile_id) values (new.id) on conflict do nothing;
  insert into public.user_roles(user_id, role) values (new.id, 'passenger') on conflict do nothing;
  return new;
end $$;
create trigger profiles_bootstrap after insert on public.profiles
  for each row execute function public.tg_profiles_bootstrap();

-- ---------- Identity -------------------------------------------------
-- Called by the registration server action (service role only) with
-- keyed HMACs computed on the server. Never receives raw CNIC numbers.
create or replace function public.identity_precheck(p_cnic_hmac text, p_cms_hmac text)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.profiles p left join public.identity_secrets s on s.profile_id = p.id
             where p.account_status = 'suspended' and (s.cnic_hmac = p_cnic_hmac or p.cms_hmac = p_cms_hmac)) then
    return 'blocked_suspended';
  end if;
  if exists (select 1 from public.identity_secrets where verified_cnic_hmac = p_cnic_hmac)
     or exists (select 1 from public.profiles where verified_cms_hmac = p_cms_hmac) then
    return 'blocked_verified';
  end if;
  if exists (select 1 from public.profiles p left join public.identity_secrets s on s.profile_id = p.id
             where p.verification_status <> 'rejected' and (s.cnic_hmac = p_cnic_hmac or p.cms_hmac = p_cms_hmac)) then
    return 'duplicate_pending';
  end if;
  return 'ok';
end $$;

-- Flags every account sharing an identity hash for admin review.
create or replace function public._flag_duplicates(p_profile uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_count integer;
begin
  with me as (
    select p.cms_hmac, s.cnic_hmac from public.profiles p
    join public.identity_secrets s on s.profile_id = p.id where p.id = p_profile
  ), dups as (
    select p.id from public.profiles p join public.identity_secrets s on s.profile_id = p.id, me
    where p.id <> p_profile and (p.cms_hmac = me.cms_hmac or s.cnic_hmac = me.cnic_hmac)
  )
  update public.profiles set duplicate_flag = true
  where id = p_profile and exists (select 1 from dups)
     or id in (select id from dups);
  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform public._audit('duplicate_identity_flagged', 'profile', p_profile::text);
  end if;
  return v_count;
end $$;

-- Users submit their university verification after uploading documents.
create or replace function public.submit_identity_verification(
  p_department text, p_program_or_designation text, p_semester smallint default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_profile public.profiles;
  v_id uuid;
  v_card public.identity_doc_type;
begin
  select * into v_profile from public.profiles where id = auth.uid() for update;
  if v_profile.id is null then raise exception 'Profile not found'; end if;
  if v_profile.account_status <> 'active' then raise exception 'Account is not active'; end if;
  if v_profile.verification_status in ('pending', 'verified') then
    raise exception 'Verification already % ', v_profile.verification_status;
  end if;
  if coalesce(trim(p_department), '') = '' or coalesce(trim(p_program_or_designation), '') = '' then
    raise exception 'Department and program/designation are required';
  end if;
  v_card := case when v_profile.user_category = 'student' then 'student_card' else 'staff_card' end;
  if (select count(distinct doc_type) from public.identity_documents
      where profile_id = v_profile.id and status = 'pending'
        and doc_type in ('cnic_front', 'cnic_back', v_card)) < 3 then
    raise exception 'Upload CNIC front, CNIC back and your university card first';
  end if;

  if v_profile.user_category = 'student' then
    insert into public.student_verifications(profile_id, cms_id, department, program, semester)
    values (v_profile.id, v_profile.university_id_number, trim(p_department), trim(p_program_or_designation), p_semester)
    returning id into v_id;
  else
    insert into public.staff_verifications(profile_id, employee_id, department, designation)
    values (v_profile.id, v_profile.university_id_number, trim(p_department), trim(p_program_or_designation))
    returning id into v_id;
  end if;

  update public.profiles set verification_status = 'pending', verification_notes = null where id = v_profile.id;
  perform public._audit('identity_submitted', 'profile', v_profile.id::text);
  perform public._notify_admins(v_profile.campus_id, 'verification_pending', 'New verification request',
    v_profile.full_name || ' submitted identity documents', jsonb_build_object('profile_id', v_profile.id));
  return v_id;
end $$;

create or replace function public.admin_review_identity(p_profile_id uuid, p_approve boolean, p_notes text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_profile public.profiles;
  v_status public.verification_status := case when p_approve then 'verified' else 'rejected' end;
  v_doc_status public.doc_review_status := case when p_approve then 'approved' else 'rejected' end;
begin
  perform public._require_admin_for_profile(p_profile_id);
  select * into v_profile from public.profiles where id = p_profile_id for update;
  if v_profile.verification_status <> 'pending' and p_approve then
    raise exception 'Only pending verifications can be approved';
  end if;
  if not p_approve and coalesce(trim(p_notes), '') = '' then
    raise exception 'A reason is required when rejecting';
  end if;

  begin
    update public.profiles
      set verification_status = v_status,
          verification_notes = p_notes,
          verified_cms_hmac = case when p_approve then cms_hmac else null end,
          duplicate_flag = case when p_approve then false else duplicate_flag end
      where id = p_profile_id;
    update public.identity_secrets
      set verified_cnic_hmac = case when p_approve then cnic_hmac else null end
      where profile_id = p_profile_id;
  exception when unique_violation then
    raise exception 'Another verified account already uses this CMS/employee ID or CNIC. Review duplicates first.'
      using errcode = '23505';
  end;

  update public.identity_documents
    set status = v_doc_status, reviewer_id = auth.uid(), review_notes = p_notes, reviewed_at = now()
    where profile_id = p_profile_id and status = 'pending' and doc_type <> 'driving_licence';
  update public.student_verifications
    set status = v_status, reviewer_id = auth.uid(), review_notes = p_notes, reviewed_at = now()
    where profile_id = p_profile_id and status = 'pending';
  update public.staff_verifications
    set status = v_status, reviewer_id = auth.uid(), review_notes = p_notes, reviewed_at = now()
    where profile_id = p_profile_id and status = 'pending';

  perform public._audit(case when p_approve then 'identity_approved' else 'identity_rejected' end,
                        'profile', p_profile_id::text, jsonb_build_object('notes', p_notes));
  perform public._notify(p_profile_id, 'verification_result',
    case when p_approve then 'Identity verified' else 'Verification rejected' end,
    case when p_approve then 'Your university identity has been verified. You can now book and offer rides.'
         else 'Your verification was rejected: ' || p_notes || '. Please upload corrected documents.' end);
end $$;

create or replace function public.admin_review_licence(p_profile_id uuid, p_approve boolean, p_notes text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_doc uuid;
begin
  perform public._require_admin_for_profile(p_profile_id);
  select id into v_doc from public.identity_documents
    where profile_id = p_profile_id and doc_type = 'driving_licence' and status = 'pending'
    order by created_at desc limit 1;
  if v_doc is null then raise exception 'No pending driving licence for this user'; end if;
  if not p_approve and coalesce(trim(p_notes), '') = '' then raise exception 'A reason is required when rejecting'; end if;
  begin
    update public.identity_documents
      set status = case when p_approve then 'approved'::public.doc_review_status else 'rejected' end,
          reviewer_id = auth.uid(), review_notes = p_notes, reviewed_at = now()
      where id = v_doc;
  exception when unique_violation then
    raise exception 'This licence number is already approved on another account' using errcode = '23505';
  end;
  update public.profiles set licence_status = case when p_approve then 'verified'::public.verification_status else 'rejected' end
    where id = p_profile_id;
  perform public._audit(case when p_approve then 'licence_approved' else 'licence_rejected' end, 'profile', p_profile_id::text,
                        jsonb_build_object('document_id', v_doc, 'notes', p_notes));
  perform public._notify(p_profile_id, 'licence_result',
    case when p_approve then 'Driving licence verified' else 'Driving licence rejected' end,
    coalesce(p_notes, 'Your driving licence has been reviewed.'));
end $$;

-- ---------- Account administration ---------------------------------
create or replace function public.admin_set_account_status(p_profile_id uuid, p_status public.account_status, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ride record;
begin
  perform public._require_admin_for_profile(p_profile_id);
  if p_profile_id = auth.uid() then raise exception 'You cannot change your own account status'; end if;
  if exists (select 1 from public.user_roles where user_id = p_profile_id and role = 'super_admin')
     and not public.is_super_admin() then
    raise exception 'Only a super admin can change another admin''s status';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;

  update public.profiles
    set account_status = p_status,
        suspension_reason = case when p_status = 'active' then null else p_reason end
    where id = p_profile_id;

  if p_status <> 'active' then
    for v_ride in select id from public.rides where provider_id = p_profile_id and status = 'scheduled' loop
      perform public._cancel_ride(v_ride.id, 'Provider account suspended');
    end loop;
    update public.ride_requests set status = 'cancelled_by_passenger', response_note = 'Account suspended'
      where passenger_id = p_profile_id and status = 'pending';
  end if;

  perform public._audit('account_' || p_status::text, 'profile', p_profile_id::text, jsonb_build_object('reason', p_reason));
  perform public._notify(p_profile_id, 'account_status', 'Account ' || p_status::text, p_reason);
end $$;

create or replace function public.admin_set_provider_status(p_profile_id uuid, p_suspend boolean, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ride record;
begin
  perform public._require_admin_for_profile(p_profile_id);
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  if p_suspend then
    update public.profiles set provider_status = 'suspended_admin', suspension_reason = p_reason where id = p_profile_id;
    for v_ride in select id from public.rides where provider_id = p_profile_id and status = 'scheduled' loop
      perform public._cancel_ride(v_ride.id, 'Ride provider privileges suspended');
    end loop;
  else
    update public.profiles set provider_status = 'inactive', suspension_reason = null where id = p_profile_id;
    perform public._refresh_provider_status(p_profile_id);
  end if;
  perform public._audit(case when p_suspend then 'provider_suspended' else 'provider_reinstated' end,
                        'profile', p_profile_id::text, jsonb_build_object('reason', p_reason));
  perform public._notify(p_profile_id, 'provider_status',
    case when p_suspend then 'Ride provider privileges suspended' else 'Ride provider privileges restored' end, p_reason);
end $$;

create or replace function public.admin_grant_role(p_user uuid, p_role public.app_role, p_campus uuid default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_super_admin();
  if p_role = 'campus_admin' and p_campus is null then raise exception 'Campus admins need a campus'; end if;
  insert into public.user_roles(user_id, role, campus_id, granted_by)
  values (p_user, p_role, case when p_role = 'campus_admin' then p_campus end, auth.uid())
  on conflict do nothing;
  perform public._audit('role_granted', 'profile', p_user::text, jsonb_build_object('role', p_role, 'campus_id', p_campus));
end $$;

create or replace function public.admin_revoke_role(p_role_id uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.user_roles;
begin
  perform public._require_super_admin();
  select * into v from public.user_roles where id = p_role_id;
  if v.id is null then raise exception 'Role not found'; end if;
  if v.user_id = auth.uid() and v.role = 'super_admin' then raise exception 'You cannot remove your own super admin role'; end if;
  if v.role = 'passenger' then raise exception 'Passenger role is permanent; suspend the account instead'; end if;
  delete from public.user_roles where id = p_role_id;
  perform public._audit('role_revoked', 'profile', v.user_id::text, to_jsonb(v));
end $$;

-- ---------- Settings administration --------------------------------
create or replace function public.admin_update_setting(p_key text, p_value jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old jsonb;
  v_num numeric;
begin
  perform public._require_super_admin();
  select value into v_old from public.admin_settings where key = p_key for update;
  if v_old is null then raise exception 'Unknown setting %', p_key; end if;

  -- Server-side validation per key.
  if p_key in ('commission.rate_percent', 'commission.grace_days', 'commission.due_days',
               'commission.reminder_days_before', 'fuel.petrol_price_pkr', 'fuel.road_factor',
               'fuel.max_route_factor', 'booking.max_seats_per_request', 'booking.max_days_ahead',
               'booking.request_expiry_minutes', 'cancellation.provider_cutoff_minutes',
               'cancellation.passenger_cutoff_minutes', 'ride.start_window_minutes',
               'location.retention_days', 'safety.max_emergency_contacts') then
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
  perform public._audit('setting_updated', 'admin_setting', p_key, jsonb_build_object('old', v_old, 'new', p_value));
end $$;

create or replace function public.admin_set_vehicle_fee(p_category text, p_amount numeric)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform public._require_super_admin();
  if p_amount is null or p_amount < 0 or p_amount > 100000 then raise exception 'Fee must be between 0 and 100,000'; end if;
  if not exists (select 1 from public.vehicle_categories where code = p_category) then
    raise exception 'Unknown vehicle category';
  end if;
  insert into public.vehicle_fee_settings(category_code, fee_amount, created_by)
  values (p_category, round(p_amount, 2), auth.uid()) returning id into v_id;
  perform public._audit('vehicle_fee_set', 'vehicle_category', p_category, jsonb_build_object('fee', p_amount));
  return v_id;
end $$;

create or replace function public.current_vehicle_fee(p_category text)
returns table(fee_setting_id uuid, fee_amount numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select id, fee_amount from public.vehicle_fee_settings
  where category_code = p_category and effective_from <= now()
  order by effective_from desc, created_at desc limit 1;
$$;
