-- Uploading with "overwrite if it exists" (upsert) needs read access to the
-- file rows as well as insert/update. The bucket is public anyway, so let
-- everyone read question images. Writes stay admin-only (see 0001).
drop policy if exists "question images read" on storage.objects;
create policy "question images read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'question-images');
