-- WHAT: more than one dog in a kennel: dogs can be marked as siblings, checked in together, and found from each other.
-- WHY: Dean's dogs can share a kennel, and picking one should bring up the other.
-- SOURCE: Dean's request, Dec 27 2026. Decision K22.
-- HOW: dogs.family_id is the same for siblings. check_in_together() does the whole group in one transaction and writes it.
--      check_in() from 009 is unchanged for one dog in an empty kennel.
-- ACCESS: same as check-in: admin, or staff of that facility. The per-dog helper cannot be called from outside.
-- Rollback: drop function public.check_in_together(bigint, uuid, jsonb, jsonb, boolean), private.check_in_together(bigint, uuid, jsonb, jsonb, boolean),
--   public.find_siblings(bigint, bigint), private.find_siblings(bigint, bigint),
--   public.remove_sibling(bigint, bigint), private.remove_sibling(bigint, bigint), private.check_in_one(bigint, uuid, jsonb, jsonb);
--   drop index public.dogs_family; alter table public.dogs drop column family_id;

alter table public.dogs add column family_id uuid;   -- blank = no known sibling
create index dogs_family on public.dogs (family_id);

-- check_in from 009 for one dog, without the empty-kennel check. Only check_in_together calls it.
create function private.check_in_one(p_site_id bigint, p_kennel_id uuid, p_dog jsonb, p_stay jsonb) returns bigint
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

-- p_dogs: a list of dogs, each like check_in's p_dog plus "stay" (same as p_stay) being shared. p_join: true when adding to a kennel that
-- already has a dog ("Add sibling"), so two people cannot put unrelated dogs in one kennel by accident.
create function private.check_in_together(p_site_id bigint, p_kennel_id uuid, p_dogs jsonb, p_stay jsonb, p_join boolean) returns integer
language plpgsql security definer set search_path to ''
as $function$
declare v_dog jsonb; v_ids bigint[]; v_here bigint[]; v_old uuid[]; v_family uuid; v_n integer;
begin
  if private.can_handle_dogs(p_site_id) is not true then raise exception 'You do not have permission to do that.'; end if;
  v_n := coalesce(jsonb_array_length(p_dogs), 0);
  if v_n < 1 then raise exception 'Enter the pet''s name.'; end if;
  perform 1 from public.layout_items
  where item_id = p_kennel_id and site_id = p_site_id and kind not in ('yard', 'hallway') for update;   -- one check-in at a time
  if not found then raise exception 'That kennel is no longer there. Refresh the page.'; end if;
  v_here := array(select dog_id from public.stays where kennel_id = p_kennel_id and actual_check_out is null);
  if cardinality(v_here) > 0 and p_join is not true then raise exception 'Someone is already in that kennel. Refresh the page.'; end if;
  if cardinality(v_here) + v_n > 4 then raise exception 'A kennel takes up to 4 dogs.'; end if;

  for v_dog in select * from jsonb_array_elements(p_dogs) loop
    perform private.check_in_one(p_site_id, p_kennel_id, v_dog, p_stay);
  end loop;

  -- Everyone now in the kennel is one family. Siblings they already had elsewhere come along.
  v_ids := array(select dog_id from public.stays where kennel_id = p_kennel_id and actual_check_out is null);
  if cardinality(v_ids) > 1 then
    v_old := array(select distinct family_id from public.dogs where dog_id = any(v_ids) and family_id is not null);
    v_family := coalesce(v_old[1], gen_random_uuid());
    update public.dogs set family_id = v_family where dog_id = any(v_ids) or family_id = any(v_old);
  end if;
  return v_n;
end;
$function$;

create function private.find_siblings(p_site_id bigint, p_dog_id bigint)
returns table (dog_id bigint, first_name text, last_name text, date_of_birth date, feeding_id smallint, needs_medicine boolean,
               photo_path text, last_visit date, in_kennel boolean)
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if private.can_handle_dogs(p_site_id) is not true then raise exception 'You do not have permission to do that.'; end if;
  return query
    select d.dog_id, d.first_name, d.last_name, d.date_of_birth, d.feeding_id, d.needs_medicine, d.photo_path,
           (select max(s.check_in_date) from public.stays s where s.dog_id = d.dog_id),
           exists (select 1 from public.stays s where s.dog_id = d.dog_id and s.actual_check_in is not null and s.actual_check_out is null)
    from public.dogs d
    where d.dog_id <> p_dog_id and d.family_id = (select x.family_id from public.dogs x where x.dog_id = p_dog_id)
    order by d.first_name, d.dog_id;
end;
$function$;

-- "Remove permanently": takes one dog out of its family. The dog and its visits stay. A family of one is no family.
create function private.remove_sibling(p_site_id bigint, p_dog_id bigint) returns void language plpgsql security definer set search_path to ''
as $function$
declare v_family uuid;
begin
  if private.can_handle_dogs(p_site_id) is not true then raise exception 'You do not have permission to do that.'; end if;
  select family_id into v_family from public.dogs where dog_id = p_dog_id for update;
  if v_family is null then raise exception 'That dog has no sibling on file. Refresh the page.'; end if;
  update public.dogs set family_id = null where dog_id = p_dog_id;
  if (select count(*) from public.dogs where family_id = v_family) = 1 then
    update public.dogs set family_id = null where family_id = v_family;
  end if;
end;
$function$;
create function public.remove_sibling(p_site_id bigint, p_dog_id bigint) returns void
language sql set search_path to '' as $function$ select private.remove_sibling(p_site_id, p_dog_id); $function$;

create function public.check_in_together(p_site_id bigint, p_kennel_id uuid, p_dogs jsonb, p_stay jsonb, p_join boolean) returns integer
language sql set search_path to '' as $function$ select private.check_in_together(p_site_id, p_kennel_id, p_dogs, p_stay, p_join); $function$;
create function public.find_siblings(p_site_id bigint, p_dog_id bigint)
returns table (dog_id bigint, first_name text, last_name text, date_of_birth date, feeding_id smallint, needs_medicine boolean,
               photo_path text, last_visit date, in_kennel boolean)
language sql stable set search_path to '' as $function$ select * from private.find_siblings(p_site_id, p_dog_id); $function$;

revoke all on function private.check_in_one(bigint, uuid, jsonb, jsonb), private.check_in_together(bigint, uuid, jsonb, jsonb, boolean),
  public.check_in_together(bigint, uuid, jsonb, jsonb, boolean), private.find_siblings(bigint, bigint), public.find_siblings(bigint, bigint),
  private.remove_sibling(bigint, bigint), public.remove_sibling(bigint, bigint) from public, anon, authenticated;
grant execute on function private.check_in_together(bigint, uuid, jsonb, jsonb, boolean), public.check_in_together(bigint, uuid, jsonb, jsonb, boolean),
  private.find_siblings(bigint, bigint), public.find_siblings(bigint, bigint),
  private.remove_sibling(bigint, bigint), public.remove_sibling(bigint, bigint) to authenticated;
