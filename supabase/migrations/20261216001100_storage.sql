-- =============================================================================
-- HOT TAKE — 1100 Storage buckets & policies
-- * avatars / post-images: objects must live under "<auth.uid()>/..." so a
--   user can only write their own folder.
-- * anon-images: images for ANONYMOUS posts. A "<uid>/" prefix in a public URL
--   would unmask the author, so these are written only by the
--   `upload-anon-image` Edge Function (service role) under random paths, and
--   ownership is recorded server-side in public.anon_image_uploads.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars',     'avatars',     true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('post-images', 'post-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('anon-images', 'anon-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "avatars: owner can upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: owner can update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars: owner can delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "post-images: owner can upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "post-images: owner can delete" on storage.objects for delete to authenticated
  using (bucket_id = 'post-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- anon-images: no client write policies at all. Only the Edge Function
-- (service role) writes here, under random paths, after auth + rate checks.

create table public.anon_image_uploads (
  path       text primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.anon_image_uploads enable row level security;
revoke all on public.anon_image_uploads from anon, authenticated;
grant all on public.anon_image_uploads to service_role;
