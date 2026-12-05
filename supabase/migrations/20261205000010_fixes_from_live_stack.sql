-- Fixes found by running the app end-to-end on a real Supabase stack.

-- 1. Anonymous visitors could not load the campus list on the registration
--    page: the policy called public.is_admin(), which anon may not execute,
--    so the whole query failed with "permission denied for function is_admin".
--    Split it: anon sees active campuses only; signed-in users keep the admin
--    branch.
drop policy if exists campuses_read on public.campuses;
drop policy if exists campuses_read_anon on public.campuses;
create policy campuses_read_anon on public.campuses for select to anon using (is_active);
create policy campuses_read on public.campuses for select to authenticated using (is_active or public.is_admin());

-- 2. A Ride Now trip carries exactly one booking. When that passenger is
--    dropped off (or marked a no-show) the ride itself must close, otherwise
--    it stayed "in progress", the passenger kept seeing a live trip and the
--    rider counted as busy until they found and tapped "Finish ride".
create or replace function public.tg_instant_ride_autoclose()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status in ('completed', 'no_show') and old.status is distinct from new.status
     and exists (select 1 from public.rides where id = new.ride_id and is_instant and status = 'in_progress')
     and not exists (select 1 from public.ride_passengers where ride_id = new.ride_id and status in ('confirmed', 'picked_up')) then
    update public.rides set status = 'completed', completed_at = now() where id = new.ride_id;
  end if;
  return null;
end $$;
revoke execute on function public.tg_instant_ride_autoclose() from public, anon, authenticated;

drop trigger if exists instant_ride_autoclose on public.ride_passengers;
create trigger instant_ride_autoclose after update of status on public.ride_passengers
  for each row execute function public.tg_instant_ride_autoclose();
