-- WHAT: the exit checklist: one list of steps an admin keeps, the ticks for each visit, and removal of a dog once every step is ticked.
-- WHY: Dean wants a dog that is leaving today to be released only after the checklist is done, with no "complete" button.
-- SOURCE: Dean's request, Dec 27 2026. Decisions K19 and K20.
-- ACCESS: admin edits the list; purchaser and site_staff read it. Ticks are written only by set_check(): admin, or staff of that facility.
--         "Today" is the date in America/Chicago, as in check_in (008).
-- Rollback: drop function public.set_check(bigint, bigint, boolean), private.set_check(bigint, bigint, boolean),
--   public.leave_today(bigint), private.leave_today(bigint); run check_out from 008 again (create or replace);
--   drop view public.kennel_dogs and the counts view, run 007 section 5 and 008's view again; drop table public.stay_checks, public.exit_checklist.

create table public.exit_checklist (
  item_id bigint generated always as identity primary key,
  label text not null check (length(btrim(label)) between 1 and 80),
  position integer not null default 0
);
-- A starting list from Dean's examples. An admin can change it on the Admin page.
insert into public.exit_checklist (label, position) values ('Wash items', 1), ('Move box to front', 2), ('Owner picked up the dog', 3);
alter table public.exit_checklist enable row level security;
create policy exit_checklist_admin_all on public.exit_checklist for all to authenticated
  using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy exit_checklist_purchaser_read on public.exit_checklist for select to authenticated using ((select private.has_role('purchaser')));
create policy exit_checklist_site_staff_read on public.exit_checklist for select to authenticated using ((select private.has_role('site_staff')));
revoke all on public.exit_checklist from anon, authenticated;
grant select, insert, update, delete on public.exit_checklist to authenticated;

create table public.stay_checks (
  stay_id bigint not null references public.stays (stay_id) on delete cascade,
  item_id bigint not null references public.exit_checklist (item_id) on delete cascade,
  done_at timestamptz not null default now(),
  done_by uuid default auth.uid(),
  primary key (stay_id, item_id)
);
create index stay_checks_item on public.stay_checks (item_id);
alter table public.stay_checks enable row level security;
create policy stay_checks_admin_read on public.stay_checks for select to authenticated using ((select private.has_role('admin')));
create policy stay_checks_purchaser_read on public.stay_checks for select to authenticated using ((select private.has_role('purchaser')));
create policy stay_checks_site_staff_read on public.stay_checks for select to authenticated
  using ((select private.has_role('site_staff')) and exists (select 1 from public.stays s where s.stay_id = stay_checks.stay_id));
revoke all on public.stay_checks from anon, authenticated;
grant select on public.stay_checks to authenticated;

-- The kennel view gains the list of ticked steps (new column at the end, so the rest is unchanged).
create or replace view public.kennel_dogs with (security_invoker = true) as
select li.site_id, s.kennel_id, s.stay_id, d.dog_id, d.first_name, d.last_name, d.date_of_birth, d.photo_path, d.needs_medicine,
       f.code as feeding_code, f.description as feeding_description,
       s.check_in_date, s.check_out_date, s.actual_check_in, s.actual_check_out, s.brought_items, s.check_out_time,
       array(select c.item_id from public.stay_checks c where c.stay_id = s.stay_id) as checked
from public.stays s
join public.layout_items li on li.item_id = s.kennel_id
join public.dogs d on d.dog_id = s.dog_id
left join public.feeding f on f.feeding_id = d.feeding_id
where s.actual_check_in is not null and s.actual_check_out is null;

-- Tick or untick one step. The last tick records the pickup time and empties the kennel. Returns true when that happened.
create function private.set_check(p_stay_id bigint, p_item_id bigint, p_done boolean) returns boolean
language plpgsql security definer set search_path to ''
as $function$
declare v_site bigint; v_out date; v_gone timestamptz;
begin
  select li.site_id, s.check_out_date, s.actual_check_out into v_site, v_out, v_gone
  from public.stays s join public.layout_items li on li.item_id = s.kennel_id
  where s.stay_id = p_stay_id and s.actual_check_in is not null for update of s;   -- one tick at a time per visit
  if private.can_handle_dogs(v_site) is not true then raise exception 'You do not have permission to do that.'; end if;
  if v_gone is not null then raise exception 'That dog was already picked up. Refresh the page.'; end if;
  if v_out is null or v_out > (now() at time zone 'America/Chicago')::date then
    raise exception 'This dog is not leaving today.';
  end if;
  if not exists (select 1 from public.exit_checklist where item_id = p_item_id) then
    raise exception 'The checklist has changed. Refresh the page.';
  end if;
  if p_done then
    insert into public.stay_checks (stay_id, item_id) values (p_stay_id, p_item_id) on conflict do nothing;
  else
    delete from public.stay_checks where stay_id = p_stay_id and item_id = p_item_id;
  end if;
  if exists (select 1 from public.exit_checklist e where not exists (
       select 1 from public.stay_checks c where c.stay_id = p_stay_id and c.item_id = e.item_id)) then
    return false;
  end if;
  update public.stays set actual_check_out = now() where stay_id = p_stay_id;
  return true;
end;
$function$;

-- The owner comes early, or no date was given: make today the check-out day, so the checklist appears.
create function private.leave_today(p_stay_id bigint) returns date language plpgsql security definer set search_path to ''
as $function$
declare v_site bigint; v_today date := (now() at time zone 'America/Chicago')::date;
begin
  select li.site_id into v_site from public.stays s join public.layout_items li on li.item_id = s.kennel_id where s.stay_id = p_stay_id;
  if private.can_handle_dogs(v_site) is not true then raise exception 'You do not have permission to do that.'; end if;
  update public.stays set check_out_date = v_today, check_out_time = null
  where stay_id = p_stay_id and actual_check_in is not null and actual_check_out is null
    and (check_out_date is null or check_out_date > v_today);
  if not found then raise exception 'Nothing to change. Refresh the page.'; end if;
  return v_today;
end;
$function$;

-- check_out from 008, now refused while a step is not ticked, so the checklist cannot be skipped. Grants stay as they were.
create or replace function private.check_out(p_stay_id bigint) returns timestamptz language plpgsql security definer set search_path to ''
as $function$
declare v_site bigint; v_at timestamptz;
begin
  select li.site_id into v_site from public.stays s join public.layout_items li on li.item_id = s.kennel_id where s.stay_id = p_stay_id;
  if private.can_handle_dogs(v_site) is not true then raise exception 'You do not have permission to do that.'; end if;
  if exists (select 1 from public.exit_checklist e where not exists (
       select 1 from public.stay_checks c where c.stay_id = p_stay_id and c.item_id = e.item_id)) then
    raise exception 'Finish the exit checklist first.';
  end if;
  update public.stays set actual_check_out = now()
  where stay_id = p_stay_id and actual_check_in is not null and actual_check_out is null
  returning actual_check_out into v_at;
  if v_at is null then raise exception 'That dog was already picked up. Refresh the page.'; end if;
  return v_at;
end;
$function$;

create function public.set_check(p_stay_id bigint, p_item_id bigint, p_done boolean) returns boolean
language sql set search_path to '' as $function$ select private.set_check(p_stay_id, p_item_id, p_done); $function$;
create function public.leave_today(p_stay_id bigint) returns date
language sql set search_path to '' as $function$ select private.leave_today(p_stay_id); $function$;
revoke all on function private.set_check(bigint, bigint, boolean), public.set_check(bigint, bigint, boolean),
  private.leave_today(bigint), public.leave_today(bigint) from public, anon;
grant execute on function private.set_check(bigint, bigint, boolean), public.set_check(bigint, bigint, boolean),
  private.leave_today(bigint), public.leave_today(bigint) to authenticated;
