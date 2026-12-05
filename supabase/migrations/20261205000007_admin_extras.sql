-- =====================================================================
-- URS — admin extras: ride cancellation, broadcasts, audited CNIC reveal.
-- =====================================================================

create or replace function public.admin_cancel_ride(p_ride_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare rd public.rides;
begin
  select * into rd from public.rides where id = p_ride_id;
  if rd.id is null then raise exception 'Ride not found'; end if;
  perform public._require_admin_for_profile(rd.provider_id);
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required'; end if;
  perform public._cancel_ride(rd.id, 'Cancelled by administrator: ' || trim(p_reason));
  perform public._notify(rd.provider_id, 'ride_cancelled', 'Ride cancelled by administrator', trim(p_reason), jsonb_build_object('ride_id', rd.id));
end $$;

create or replace function public.admin_broadcast(p_campus_id uuid, p_audience text, p_title text, p_body text)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n integer;
begin
  if p_campus_id is null then perform public._require_super_admin();
  elsif not public.admin_can_access_campus(p_campus_id) then raise exception 'Not authorised for this campus' using errcode = '42501';
  end if;
  if p_audience not in ('all', 'providers', 'passengers') then raise exception 'Unknown audience'; end if;
  if char_length(coalesce(trim(p_title), '')) < 3 or char_length(coalesce(trim(p_body), '')) < 5 then
    raise exception 'Title and message are required';
  end if;
  insert into public.notifications(user_id, type, title, body, data)
  select p.id, 'announcement', left(trim(p_title), 120), left(trim(p_body), 1000), jsonb_build_object('campus_id', p_campus_id)
  from public.profiles p
  where p.account_status = 'active' and (p_campus_id is null or p.campus_id = p_campus_id)
    and (p_audience = 'all'
      or (p_audience = 'providers' and p.provider_status <> 'inactive')
      or (p_audience = 'passengers' and p.provider_status = 'inactive'));
  get diagnostics v_n = row_count;
  perform public._audit('broadcast_sent', 'notification', null,
    jsonb_build_object('campus_id', p_campus_id, 'audience', p_audience, 'title', p_title, 'recipients', v_n));
  return v_n;
end $$;

-- Returns the encrypted CNIC to a super admin and records who looked and why.
create or replace function public.admin_get_cnic_ciphertext(p_profile_id uuid, p_reason text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare v text;
begin
  perform public._require_super_admin();
  if char_length(coalesce(trim(p_reason), '')) < 10 then raise exception 'Give a reason (at least 10 characters)'; end if;
  select cnic_ciphertext into v from public.identity_secrets where profile_id = p_profile_id;
  if v is null then raise exception 'No identity record'; end if;
  perform public._audit('cnic_revealed', 'profile', p_profile_id::text, jsonb_build_object('reason', trim(p_reason)));
  return v;
end $$;

-- Accounts sharing an identity hash with the given profile (admin review of duplicates).
create or replace function public.admin_identity_duplicates(p_profile_id uuid)
returns table(profile_id uuid, full_name text, email text, verification_status public.verification_status,
              account_status public.account_status, same_cnic boolean, same_university_id boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin_for_profile(p_profile_id);
  return query
  select p.id, p.full_name, p.email, p.verification_status, p.account_status,
    s.cnic_hmac = me_s.cnic_hmac, p.cms_hmac = me.cms_hmac, p.created_at
  from public.profiles me join public.identity_secrets me_s on me_s.profile_id = me.id,
       public.profiles p join public.identity_secrets s on s.profile_id = p.id
  where me.id = p_profile_id and p.id <> me.id and (s.cnic_hmac = me_s.cnic_hmac or p.cms_hmac = me.cms_hmac);
end $$;

-- Campus-wise breakdown for the overview (super admin).
create or replace function public.admin_campus_breakdown()
returns table(campus_id uuid, campus_name text, users bigint, verified bigint, providers bigint, rides_completed bigint, contributions numeric)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'Admin only' using errcode = '42501'; end if;
  return query
  select c.id, c.name,
    (select count(*) from public.profiles p where p.campus_id = c.id),
    (select count(*) from public.profiles p where p.campus_id = c.id and p.verification_status = 'verified'),
    (select count(*) from public.profiles p where p.campus_id = c.id and p.provider_status = 'active'),
    (select count(*) from public.rides r where r.campus_id = c.id and r.status = 'completed'),
    coalesce((select sum(pm.amount) from public.payments pm join public.ride_passengers t on t.id = pm.ride_passenger_id
              join public.rides r on r.id = t.ride_id
              where r.campus_id = c.id and pm.status = 'succeeded' and not pm.is_test), 0)
  from public.campuses c
  where public.admin_can_access_campus(c.id)
  order by c.name;
end $$;

revoke execute on function public.admin_cancel_ride(uuid, text), public.admin_broadcast(uuid, text, text, text),
  public.admin_get_cnic_ciphertext(uuid, text), public.admin_identity_duplicates(uuid), public.admin_campus_breakdown()
  from public, anon;
grant execute on function public.admin_cancel_ride(uuid, text), public.admin_broadcast(uuid, text, text, text),
  public.admin_get_cnic_ciphertext(uuid, text), public.admin_identity_duplicates(uuid), public.admin_campus_breakdown()
  to authenticated, service_role;
