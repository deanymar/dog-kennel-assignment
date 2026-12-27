-- WHAT: a private storage bucket for dog photos, who may add and see them, and check_in() now saves the photo on the dog.
-- WHY: Dean wants to click "No photo" or paste a picture when checking a dog in.
-- SOURCE: Dean's request, Dec 27 2026. Decision K18.
-- ACCESS: bucket is private (pages get short-lived links). Admin, purchaser and site_staff see all dog photos (a returning dog may come
--         from another facility). Admin adds anywhere; site_staff only into their own facility's folder. Nobody replaces a file; only an
--         admin deletes. Files are at most 2 MB and must be images (the page shrinks them first).
-- Rollback: drop the three dog_photos_* policies on storage.objects; empty and delete the bucket in Storage; run check_in from 008 again.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dog-photos', 'dog-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy dog_photos_read on storage.objects for select to authenticated using (
  bucket_id = 'dog-photos' and ((select private.has_role('admin')) or (select private.has_role('purchaser')) or (select private.has_role('site_staff'))));
-- Path is <facility id>/<random id>.jpg
create policy dog_photos_add on storage.objects for insert to authenticated with check (
  bucket_id = 'dog-photos' and name ~ '^[0-9]+/[0-9a-f-]{36}\.jpg$'
  and ((select private.has_role('admin'))
       or ((select private.has_role('site_staff')) and private.is_assigned_site(split_part(name, '/', 1)::bigint))));
create policy dog_photos_admin_delete on storage.objects for delete to authenticated using (
  bucket_id = 'dog-photos' and (select private.has_role('admin')));

-- check_in from 008, with the photo added. Grants stay as they were.
create or replace function private.check_in(p_site_id bigint, p_kennel_id uuid, p_dog jsonb, p_stay jsonb) returns bigint
language plpgsql security definer set search_path to ''
as $function$
declare
  v_dog bigint := nullif(p_dog ->> 'dog_id', '')::bigint;
  v_name text := btrim(coalesce(p_dog ->> 'first_name', ''));
  v_arrived timestamptz := coalesce(nullif(p_stay ->> 'arrived', '')::timestamptz, now());
  v_day date;
  v_out date := nullif(p_stay ->> 'check_out_date', '')::date;
  v_stay bigint;
  v_photo text := nullif(p_dog ->> 'photo_path', '');
begin
  if private.can_handle_dogs(p_site_id) is not true then raise exception 'You do not have permission to do that.'; end if;
  if v_name = '' then raise exception 'Enter the pet''s name.'; end if;
  if length(v_name) > 60 or length(coalesce(p_dog ->> 'last_name', '')) > 60 then raise exception 'That name is too long.'; end if;
  if v_arrived > now() + interval '10 minutes' then raise exception 'The check-in time is in the future.'; end if;
  v_day := (v_arrived at time zone 'America/Chicago')::date;
  if v_out < v_day then raise exception 'Check-out is before check-in.'; end if;
  if jsonb_array_length(coalesce(p_stay -> 'brought', '[]'::jsonb)) > 30 or length(coalesce(p_stay ->> 'brought', '')) > 1000 then
    raise exception 'The list of things brought is too long.';
  end if;

  if v_photo is not null and (split_part(v_photo, '/', 1) <> p_site_id::text
     or not exists (select 1 from storage.objects where bucket_id = 'dog-photos' and name = v_photo)) then
    raise exception 'The photo did not upload. Choose it again.';
  end if;

  perform 1 from public.layout_items
  where item_id = p_kennel_id and site_id = p_site_id and kind not in ('yard', 'hallway') for update;   -- one check-in at a time
  if not found then raise exception 'That kennel is no longer there. Refresh the page.'; end if;
  if exists (select 1 from public.stays where kennel_id = p_kennel_id and actual_check_out is null) then
    raise exception 'Someone is already in that kennel. Refresh the page.';
  end if;

  if v_dog is null then
    insert into public.dogs (first_name, last_name, date_of_birth, feeding_id, needs_medicine, photo_path)
    values (v_name, nullif(btrim(p_dog ->> 'last_name'), ''), nullif(p_dog ->> 'date_of_birth', '')::date,
            nullif(p_dog ->> 'feeding_id', '')::smallint, coalesce((p_dog ->> 'needs_medicine')::boolean, false), v_photo)
    returning dog_id into v_dog;
  else
    update public.dogs set first_name = v_name, last_name = nullif(btrim(p_dog ->> 'last_name'), ''),
      date_of_birth = nullif(p_dog ->> 'date_of_birth', '')::date, feeding_id = nullif(p_dog ->> 'feeding_id', '')::smallint,
      needs_medicine = coalesce((p_dog ->> 'needs_medicine')::boolean, false),
      photo_path = coalesce(v_photo, photo_path)
    where dog_id = v_dog;                                                   -- also locks the dog until we are done
    if not found then raise exception 'That dog is no longer on file.'; end if;
    if exists (select 1 from public.stays where dog_id = v_dog and actual_check_in is not null and actual_check_out is null) then
      raise exception '% is already checked in.', v_name;
    end if;
  end if;

  insert into public.stays (dog_id, kennel_id, check_in_date, check_out_date, check_out_time, actual_check_in, brought_items)
  values (v_dog, p_kennel_id, v_day, v_out, nullif(p_stay ->> 'check_out_time', '')::time, v_arrived,
          array(select btrim(x) from jsonb_array_elements_text(coalesce(p_stay -> 'brought', '[]'::jsonb)) x where btrim(x) <> ''))
  returning stay_id into v_stay;
  return v_stay;
end;
$function$;

-- Pickup: stamps the time on the database's clock. The visit stays on file; the kennel becomes empty.
