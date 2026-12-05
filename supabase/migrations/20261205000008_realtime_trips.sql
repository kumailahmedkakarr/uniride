-- Live trip status for the provider's active-ride screen (RLS still applies to realtime).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'ride_passengers') then
    alter publication supabase_realtime add table public.ride_passengers;
  end if;
end $$;
