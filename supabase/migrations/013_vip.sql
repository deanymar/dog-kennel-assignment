-- WHAT: a VIP flag on each dog. A kennel with a VIP dog in it says VIP.
-- WHY: Dean's request.
-- SOURCE: Dean's request, Dec 27 2026. Decision K30.
-- HOW: dogs.vip stays with the dog from visit to visit. It is set on the check-in form, or with set_vip() on the card of a dog that is in.
-- ACCESS: no new table. Changing it is the same as check-in: admin, or staff of that facility. Everyone who sees a kennel sees VIP.
-- Rollback: drop function public.set_vip(bigint, boolean), private.set_vip(bigint, boolean); then put back kennel_dogs from 010 (drop view first),
--   check_in_one and find_siblings from 011, find_dogs from 008, and: alter table public.dogs drop column vip.

alter table public.dogs add column vip boolean not null default false;

-- The kennel view gains the flag (new column at the end, so the rest is unchanged).
create or replace view public.kennel_dogs with (security_invoker = true) as
select li.site_id, s.kennel_id, s.stay_id, d.dog_id, d.first_name, d.last_name, d.date_of_birth, d.photo_path, d.needs_medicine,
       f.code as feeding_code, f.description as feeding_description,
       s.check_in_date, s.check_out_date, s.actual_check_in, s.actual_check_out, s.brought_items, s.check_out_time,
       array(select c.item_id from public.stay_checks c where c.stay_id = s.stay_id) as checked,
       d.vip
from public.stays s
join public.layout_items li on li.item_id = s.kennel_id
join public.dogs d on d.dog_id = s.dog_id
left join public.feeding f on f.feeding_id = d.feeding_id
where s.actual_check_in is not null and s.actual_check_out is null;

-- check_in_one from 011, now saving the flag.
create or replace function private.check_in_one(p_site_id bigint, p_kennel_id uuid, p_dog jsonb, p_stay jsonb) returns bigint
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
    insert into public.dogs (first_name, last_name, date_of_birth, feeding_id, needs_medicine, photo_path, vip)
    values (v_name, nullif(btrim(p_dog ->> 'last_name'), ''), nullif(p_dog ->> 'date_of_birth', '')::date,
            nullif(p_dog ->> 'feeding_id', '')::smallint, coalesce((p_dog ->> 'needs_medicine')::boolean, false), v_photo,
            coalesce((p_dog ->> 'vip')::boolean, false))
    returning dog_id into v_dog;
  else
    update public.dogs set first_name = v_name, last_name = nullif(btrim(p_dog ->> 'last_name'), ''),
      date_of_birth = nullif(p_dog ->> 'date_of_birth', '')::date, feeding_id = nullif(p_dog ->> 'feeding_id', '')::smallint,
      needs_medicine = coalesce((p_dog ->> 'needs_medicine')::boolean, false),
      photo_path = coalesce(v_photo, photo_path),
      vip = coalesce((p_dog ->> 'vip')::boolean, vip)                        -- not sent = leave it as it was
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

-- The two look-ups from 008 and 011 also return the flag, so picking a returning VIP does not lose it. A new result column needs a drop.
drop function public.find_dogs(bigint, text);
drop function private.find_dogs(bigint, text);
create function private.find_dogs(p_site_id bigint, p_name text)
returns table (dog_id bigint, first_name text, last_name text, date_of_birth date, feeding_id smallint, needs_medicine boolean,
               photo_path text, last_visit date, in_kennel boolean, vip boolean)
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if private.can_handle_dogs(p_site_id) is not true then raise exception 'You do not have permission to do that.'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then return; end if;
  return query
    select d.dog_id, d.first_name, d.last_name, d.date_of_birth, d.feeding_id, d.needs_medicine, d.photo_path,
           (select max(s.check_in_date) from public.stays s where s.dog_id = d.dog_id),
           exists (select 1 from public.stays s where s.dog_id = d.dog_id and s.actual_check_in is not null and s.actual_check_out is null),
           d.vip
    from public.dogs d
    where left(lower(d.first_name), length(btrim(p_name))) = lower(btrim(p_name))
    order by d.first_name, d.last_name, d.dog_id
    limit 8;
end;
$function$;
create function public.find_dogs(p_site_id bigint, p_name text)
returns table (dog_id bigint, first_name text, last_name text, date_of_birth date, feeding_id smallint, needs_medicine boolean,
               photo_path text, last_visit date, in_kennel boolean, vip boolean)
language sql stable set search_path to '' as $function$ select * from private.find_dogs(p_site_id, p_name); $function$;
revoke all on function private.find_dogs(bigint, text), public.find_dogs(bigint, text) from public, anon, authenticated;
grant execute on function private.find_dogs(bigint, text), public.find_dogs(bigint, text) to authenticated;

drop function public.find_siblings(bigint, bigint);
drop function private.find_siblings(bigint, bigint);
create function private.find_siblings(p_site_id bigint, p_dog_id bigint)
returns table (dog_id bigint, first_name text, last_name text, date_of_birth date, feeding_id smallint, needs_medicine boolean,
               photo_path text, last_visit date, in_kennel boolean, vip boolean)
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if private.can_handle_dogs(p_site_id) is not true then raise exception 'You do not have permission to do that.'; end if;
  return query
    select d.dog_id, d.first_name, d.last_name, d.date_of_birth, d.feeding_id, d.needs_medicine, d.photo_path,
           (select max(s.check_in_date) from public.stays s where s.dog_id = d.dog_id),
           exists (select 1 from public.stays s where s.dog_id = d.dog_id and s.actual_check_in is not null and s.actual_check_out is null),
           d.vip
    from public.dogs d
    where d.dog_id <> p_dog_id and d.family_id = (select x.family_id from public.dogs x where x.dog_id = p_dog_id)
    order by d.first_name, d.dog_id;
end;
$function$;
create function public.find_siblings(p_site_id bigint, p_dog_id bigint)
returns table (dog_id bigint, first_name text, last_name text, date_of_birth date, feeding_id smallint, needs_medicine boolean,
               photo_path text, last_visit date, in_kennel boolean, vip boolean)
language sql stable set search_path to '' as $function$ select * from private.find_siblings(p_site_id, p_dog_id); $function$;
revoke all on function private.find_siblings(bigint, bigint), public.find_siblings(bigint, bigint) from public, anon, authenticated;
grant execute on function private.find_siblings(bigint, bigint), public.find_siblings(bigint, bigint) to authenticated;

-- The switch on the card: only for a dog that is in a kennel now, at a facility the person can handle.
create function private.set_vip(p_stay_id bigint, p_vip boolean) returns void
language plpgsql security definer set search_path to ''
as $function$
declare v_site bigint; v_dog bigint;
begin
  select li.site_id, s.dog_id into v_site, v_dog
  from public.stays s join public.layout_items li on li.item_id = s.kennel_id
  where s.stay_id = p_stay_id and s.actual_check_in is not null and s.actual_check_out is null;
  if v_dog is null then raise exception 'That dog is no longer in a kennel. Refresh the page.'; end if;
  if private.can_handle_dogs(v_site) is not true then raise exception 'You do not have permission to do that.'; end if;
  update public.dogs set vip = coalesce(p_vip, false) where dog_id = v_dog;
end;
$function$;
create function public.set_vip(p_stay_id bigint, p_vip boolean) returns void
language sql set search_path to '' as $function$ select private.set_vip(p_stay_id, p_vip); $function$;
revoke all on function private.set_vip(bigint, boolean), public.set_vip(bigint, boolean) from public, anon, authenticated;
grant execute on function private.set_vip(bigint, boolean), public.set_vip(bigint, boolean) to authenticated;
