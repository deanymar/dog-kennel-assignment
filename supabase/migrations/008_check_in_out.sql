-- WHAT: check a dog in to an empty kennel and check it out (pickup), from the app. Adds a planned pickup time to a visit.
-- WHY: Dean wants to create the dog on an empty kennel and mark it picked up from its card.
-- SOURCE: Dean's request, Dec 27 2026. Decisions K15 and K16.
-- ACCESS: admin at every facility; site_staff only at facilities they are assigned to; purchaser cannot. Nobody gets new direct writes on
--         the tables: the three functions below check the person, then write only these fields.
-- Applied to Supabase project Dog Kennel Assignment (mdrmtmlysnpugejpkyzc) as migration 008_check_in_out. [Dec 27 2026]
-- Rollback: drop function public.check_in(bigint, uuid, jsonb, jsonb), private.check_in(bigint, uuid, jsonb, jsonb),
--   public.check_out(bigint), private.check_out(bigint), public.find_dogs(bigint, text), private.find_dogs(bigint, text),
--   private.can_handle_dogs(bigint); then drop view public.kennel_dogs, run section 5 of 007 again (and the counts view after it);
--   alter table public.stays drop column check_out_time.

alter table public.stays add column check_out_time time;   -- planned time of day; blank = not given

create or replace view public.kennel_dogs with (security_invoker = true) as
select li.site_id, s.kennel_id, s.stay_id, d.dog_id, d.first_name, d.last_name, d.date_of_birth, d.photo_path, d.needs_medicine,
       f.code as feeding_code, f.description as feeding_description,
       s.check_in_date, s.check_out_date, s.actual_check_in, s.actual_check_out, s.brought_items, s.check_out_time
from public.stays s
join public.layout_items li on li.item_id = s.kennel_id
join public.dogs d on d.dog_id = s.dog_id
left join public.feeding f on f.feeding_id = d.feeding_id
where s.actual_check_in is not null and s.actual_check_out is null;

create function private.can_handle_dogs(p_site_id bigint) returns boolean language sql stable set search_path to ''
as $function$
  select private.has_role('admin') or (private.has_role('site_staff') and private.is_assigned_site(p_site_id));
$function$;

-- Dogs already on file whose name starts with what was typed, so a returning dog fills in its own details.
create function private.find_dogs(p_site_id bigint, p_name text)
returns table (dog_id bigint, first_name text, last_name text, date_of_birth date, feeding_id smallint, needs_medicine boolean,
               photo_path text, last_visit date, in_kennel boolean)
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if private.can_handle_dogs(p_site_id) is not true then raise exception 'You do not have permission to do that.'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then return; end if;
  return query
    select d.dog_id, d.first_name, d.last_name, d.date_of_birth, d.feeding_id, d.needs_medicine, d.photo_path,
           (select max(s.check_in_date) from public.stays s where s.dog_id = d.dog_id),
           exists (select 1 from public.stays s where s.dog_id = d.dog_id and s.actual_check_in is not null and s.actual_check_out is null)
    from public.dogs d
    where left(lower(d.first_name), length(btrim(p_name))) = lower(btrim(p_name))
    order by d.first_name, d.last_name, d.dog_id
    limit 8;
end;
$function$;

-- p_dog: dog_id (blank for a new dog), first_name, last_name, date_of_birth, feeding_id, needs_medicine.
-- p_stay: arrived (timestamp), check_out_date, check_out_time, brought (list of text).
create function private.check_in(p_site_id bigint, p_kennel_id uuid, p_dog jsonb, p_stay jsonb) returns bigint
language plpgsql security definer set search_path to ''
as $function$
declare
  v_dog bigint := nullif(p_dog ->> 'dog_id', '')::bigint;
  v_name text := btrim(coalesce(p_dog ->> 'first_name', ''));
  v_arrived timestamptz := coalesce(nullif(p_stay ->> 'arrived', '')::timestamptz, now());
  v_day date;
  v_out date := nullif(p_stay ->> 'check_out_date', '')::date;
  v_stay bigint;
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

  perform 1 from public.layout_items
  where item_id = p_kennel_id and site_id = p_site_id and kind not in ('yard', 'hallway') for update;   -- one check-in at a time
  if not found then raise exception 'That kennel is no longer there. Refresh the page.'; end if;
  if exists (select 1 from public.stays where kennel_id = p_kennel_id and actual_check_out is null) then
    raise exception 'Someone is already in that kennel. Refresh the page.';
  end if;

  if v_dog is null then
    insert into public.dogs (first_name, last_name, date_of_birth, feeding_id, needs_medicine)
    values (v_name, nullif(btrim(p_dog ->> 'last_name'), ''), nullif(p_dog ->> 'date_of_birth', '')::date,
            nullif(p_dog ->> 'feeding_id', '')::smallint, coalesce((p_dog ->> 'needs_medicine')::boolean, false))
    returning dog_id into v_dog;
  else
    update public.dogs set first_name = v_name, last_name = nullif(btrim(p_dog ->> 'last_name'), ''),
      date_of_birth = nullif(p_dog ->> 'date_of_birth', '')::date, feeding_id = nullif(p_dog ->> 'feeding_id', '')::smallint,
      needs_medicine = coalesce((p_dog ->> 'needs_medicine')::boolean, false)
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
create function private.check_out(p_stay_id bigint) returns timestamptz language plpgsql security definer set search_path to ''
as $function$
declare v_site bigint; v_at timestamptz;
begin
  select li.site_id into v_site from public.stays s join public.layout_items li on li.item_id = s.kennel_id where s.stay_id = p_stay_id;
  if private.can_handle_dogs(v_site) is not true then raise exception 'You do not have permission to do that.'; end if;
  update public.stays set actual_check_out = now()
  where stay_id = p_stay_id and actual_check_in is not null and actual_check_out is null
  returning actual_check_out into v_at;
  if v_at is null then raise exception 'That dog was already picked up. Refresh the page.'; end if;
  return v_at;
end;
$function$;

create function public.find_dogs(p_site_id bigint, p_name text)
returns table (dog_id bigint, first_name text, last_name text, date_of_birth date, feeding_id smallint, needs_medicine boolean,
               photo_path text, last_visit date, in_kennel boolean)
language sql stable set search_path to '' as $function$ select * from private.find_dogs(p_site_id, p_name); $function$;
create function public.check_in(p_site_id bigint, p_kennel_id uuid, p_dog jsonb, p_stay jsonb) returns bigint
language sql set search_path to '' as $function$ select private.check_in(p_site_id, p_kennel_id, p_dog, p_stay); $function$;
create function public.check_out(p_stay_id bigint) returns timestamptz
language sql set search_path to '' as $function$ select private.check_out(p_stay_id); $function$;

revoke all on function private.can_handle_dogs(bigint), private.find_dogs(bigint, text), private.check_in(bigint, uuid, jsonb, jsonb),
  private.check_out(bigint), public.find_dogs(bigint, text), public.check_in(bigint, uuid, jsonb, jsonb), public.check_out(bigint)
  from public, anon;
grant execute on function private.can_handle_dogs(bigint), private.find_dogs(bigint, text), private.check_in(bigint, uuid, jsonb, jsonb),
  private.check_out(bigint), public.find_dogs(bigint, text), public.check_in(bigint, uuid, jsonb, jsonb), public.check_out(bigint)
  to authenticated;
