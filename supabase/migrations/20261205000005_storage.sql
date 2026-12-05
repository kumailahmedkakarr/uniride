-- =====================================================================
-- URS — private Storage buckets and object policies.
-- Object path convention: <owner auth uid>/<random uuid>.<ext>
-- Nothing is public; the server issues short-lived signed URLs after an
-- authorisation check (see src/lib/storage).
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('profile-photos',     'profile-photos',     false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('vehicle-photos',     'vehicle-photos',     false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('vehicle-documents',  'vehicle-documents',  false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('identity-documents', 'identity-documents', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('driving-licenses',   'driving-licenses',   false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('payment-receipts',   'payment-receipts',   false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Owner uid from the first path segment (null when malformed).
create or replace function public.storage_owner(p_name text) returns uuid
language plpgsql immutable as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end $$;
grant execute on function public.storage_owner(text) to authenticated, service_role;

-- Safe file names only: <uid>/<name>.<ext>, no traversal, limited charset.
create or replace function public.storage_name_ok(p_name text) returns boolean
language sql immutable as $$
  select p_name ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp|pdf)$';
$$;
grant execute on function public.storage_name_ok(text) to authenticated, service_role;

create policy urs_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('profile-photos', 'vehicle-photos', 'vehicle-documents', 'identity-documents',
                            'driving-licenses', 'payment-receipts')
              and public.storage_owner(name) = auth.uid()
              and public.storage_name_ok(name));

create policy urs_owner_read on storage.objects for select to authenticated
  using (bucket_id in ('profile-photos', 'vehicle-photos', 'vehicle-documents', 'identity-documents',
                       'driving-licenses', 'payment-receipts')
         and public.storage_owner(name) = auth.uid());

-- Identity, licence and receipt evidence cannot be altered or deleted by users.
create policy urs_owner_delete on storage.objects for delete to authenticated
  using (bucket_id in ('profile-photos', 'vehicle-photos', 'vehicle-documents')
         and public.storage_owner(name) = auth.uid());

create policy urs_admin_read on storage.objects for select to authenticated
  using (bucket_id in ('profile-photos', 'vehicle-photos', 'vehicle-documents', 'identity-documents',
                       'driving-licenses', 'payment-receipts')
         and public.is_admin()
         and public.admin_can_access_profile(public.storage_owner(name)));
