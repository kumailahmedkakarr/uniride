-- A timed-out Ride Now request stayed 'searching' until the maintenance job
-- ran. The one-live-request-per-passenger index then blocked a new request
-- until that job ran, which on Vercel Hobby (daily cron) could be up to a day.
-- Expire the passenger's own stale request just before inserting a new one.
create or replace function public.tg_instant_expire_own_stale()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.instant_requests set status = 'expired'
   where passenger_id = new.passenger_id and status = 'searching' and expires_at <= now();
  return new;
end $$;
revoke execute on function public.tg_instant_expire_own_stale() from public, anon, authenticated;

drop trigger if exists instant_expire_own_stale on public.instant_requests;
create trigger instant_expire_own_stale before insert on public.instant_requests
  for each row execute function public.tg_instant_expire_own_stale();
