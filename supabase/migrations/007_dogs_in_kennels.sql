-- WHAT: puts dogs in kennels. Adds the feeding code list, a feeding code and medicine flag on each dog, the link from a visit to a kennel,
--       a view of who is in each kennel now, a "full" count per facility, and a password-checked way to delete a whole layout.
-- WHY: Dean wants to hover a kennel and see the dog in it, and to delete a layout only after typing the password again.
-- SOURCE: Dean's requests, Dec 27 2026. Feeding codes are the ones used at work. Closes the TODO in 003 (stays.kennel_id).
-- ACCESS: admin changes everything; purchaser reads; site_staff read only dogs with a visit in a kennel at a facility they are assigned to.
-- Applied to Supabase project Dog Kennel Assignment (mdrmtmlysnpugejpkyzc) as migration 007_dogs_in_kennels. [Dec 27 2026]
-- Rollback: drop view public.kennel_dogs; drop function public.delete_layout(bigint), private.delete_layout(bigint);
--   drop trigger kennel_in_use on public.layout_items; drop function private.kennel_in_use();
--   drop policy dogs_site_staff_read on public.dogs; drop policy stays_site_staff_read on public.stays;
--   alter table public.dogs drop column feeding_id, drop column needs_medicine; drop table public.feeding;
--   alter table public.stays drop constraint stays_kennel_id_fkey; grant delete on public.facility_layouts to authenticated;
--   then drop view public.facility_kennel_counts and create it again as in 006 (with its revoke and grant).

-- 1. Feeding codes: number, code, and the sentence that explains it.
create table public.feeding (
  feeding_id smallint primary key,
  code text not null unique,
  description text not null
);
insert into public.feeding (feeding_id, code, description) values
  (1, 'SID', 'Once per day'),
  (2, 'BID', 'Twice per day'),
  (3, 'TID', 'Three times per day'),
  (4, 'FF', 'Free feed, refill as needed');

alter table public.feeding enable row level security;
create policy feeding_admin_all on public.feeding for all to authenticated
  using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy feeding_purchaser_read on public.feeding for select to authenticated using ((select private.has_role('purchaser')));
create policy feeding_site_staff_read on public.feeding for select to authenticated using ((select private.has_role('site_staff')));
revoke all on public.feeding from anon, authenticated;
grant select, insert, update, delete on public.feeding to authenticated;

-- 2. On the dog. Blank feeding means nobody has entered it yet.
alter table public.dogs
  add column feeding_id smallint references public.feeding (feeding_id),
  add column needs_medicine boolean not null default false;

-- 3. Link a visit to a kennel. The layout names kennels by uuid, so the unused bigint column changes type. Stops if anything is in it.
do $$ begin
  if exists (select 1 from public.stays where kennel_id is not null) then raise exception 'stays.kennel_id already has values'; end if;
end $$;
alter table public.stays alter column kennel_id type uuid using null;
alter table public.stays add constraint stays_kennel_id_fkey foreign key (kennel_id) references public.layout_items (item_id) on delete set null;
create index stays_kennel on public.stays (kennel_id);

-- A kennel cannot be removed while a visit that has not ended uses it. After pickup it can; the old visit then has a blank kennel.
create function private.kennel_in_use() returns trigger language plpgsql set search_path to ''
as $function$
begin
  if exists (select 1 from public.stays where kennel_id = old.item_id and actual_check_out is null) then
    raise exception 'Kennel % has a dog in it. Check the dog out or move it first.', old.label;
  end if;
  return old;
end;
$function$;
create trigger kennel_in_use before delete on public.layout_items for each row execute function private.kennel_in_use();

-- 4. Staff see visits in their own facilities, and those dogs. TRUNCATE ignores row-level security, so it is taken away (as in 002).
create policy stays_site_staff_read on public.stays for select to authenticated
  using ((select private.has_role('site_staff')) and exists (
    select 1 from public.layout_items li where li.item_id = stays.kennel_id and private.is_assigned_site(li.site_id)));
create policy dogs_site_staff_read on public.dogs for select to authenticated
  using ((select private.has_role('site_staff')) and exists (select 1 from public.stays s where s.dog_id = dogs.dog_id));
revoke truncate, references, trigger on public.dogs, public.stays from authenticated;
revoke all on public.dog_stay_summary from authenticated;
grant select on public.dog_stay_summary to authenticated;

-- 5. One row per dog in a kennel right now: arrived, not picked up yet.
create view public.kennel_dogs with (security_invoker = true) as
select li.site_id, s.kennel_id, s.stay_id, d.dog_id, d.first_name, d.last_name, d.date_of_birth, d.photo_path, d.needs_medicine,
       f.code as feeding_code, f.description as feeding_description,
       s.check_in_date, s.check_out_date, s.actual_check_in, s.actual_check_out, s.brought_items
from public.stays s
join public.layout_items li on li.item_id = s.kennel_id
join public.dogs d on d.dog_id = s.dog_id
left join public.feeding f on f.feeding_id = d.feeding_id
where s.actual_check_in is not null and s.actual_check_out is null;
revoke all on public.kennel_dogs from anon, authenticated;
grant select on public.kennel_dogs to authenticated;

create or replace view public.facility_kennel_counts with (security_invoker = true) as
select li.site_id, count(*)::integer as kennels,
       (count(*) filter (where exists (select 1 from public.kennel_dogs k where k.kennel_id = li.item_id)))::integer as full_kennels
from public.layout_items li
where li.kind not in ('yard', 'hallway')
group by li.site_id;

-- 6. Delete a whole layout. The page signs the admin in again first; the database checks that a password was typed in the last 2 minutes
--    (Supabase stamps the time into the session). Direct deletes are taken away, so this is the only way.
revoke delete on public.facility_layouts from authenticated;
create function private.delete_layout(p_site_id bigint) returns void language plpgsql security definer set search_path to ''
as $function$
declare n integer;
begin
  if private.has_role('admin') is not true then raise exception 'Only an admin can delete a layout.'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)) a
                 where a ->> 'method' = 'password' and (a ->> 'timestamp')::numeric > extract(epoch from now()) - 120) then
    raise exception 'Type your password again to delete a layout.';
  end if;
  select count(distinct s.kennel_id) into n from public.stays s join public.layout_items li on li.item_id = s.kennel_id
  where li.site_id = p_site_id and s.actual_check_out is null;
  if n > 0 then raise exception 'Dogs are still booked in % of these kennels. Check them out first.', n; end if;
  delete from public.facility_layouts where site_id = p_site_id;   -- its kennels, yards and hallways go with it
  if not found then raise exception 'There is no layout to delete.'; end if;
  delete from public.layout_drafts where site_id = p_site_id and user_id = (select auth.uid());
end;
$function$;
create function public.delete_layout(p_site_id bigint) returns void language sql set search_path to ''
as $function$ select private.delete_layout(p_site_id); $function$;
revoke all on function private.delete_layout(bigint), public.delete_layout(bigint), private.kennel_in_use() from public, anon;
grant execute on function private.delete_layout(bigint), public.delete_layout(bigint) to authenticated;
