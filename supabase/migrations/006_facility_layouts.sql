-- WHAT: the top-down layout of each facility: its floor size, everything placed on it, and proposed changes waiting for an admin.
-- WHY: anyone who can open a facility may draw a layout. An admin's save goes live. Anyone else's save waits as a request, so the
--      live layout never changes until an admin approves it. The database enforces this, not the page.
-- DECISION: K9 (Dec 27 2026).
-- SOURCE: Dean's request and answers, Dec 27 2026.
-- Applied to Supabase project Dog Kennel Assignment (mdrmtmlysnpugejpkyzc) as migration 006_facility_layouts. [Dec 27 2026]
-- Additive only: nothing existing changes. No data is deleted.
-- Rollback:
--   drop view public.facility_kennel_counts;
--   drop function public.review_layout(bigint, boolean, integer, text);
--   drop function public.save_layout(bigint, numeric, numeric, jsonb, integer);
--   drop function private.apply_layout(bigint, numeric, numeric, jsonb);
--   drop table public.layout_drafts; drop table public.layout_requests; drop table public.layout_items; drop table public.facility_layouts;
--   drop function private.can_open_site(bigint);

-- 0. Logged-in users may call the helper functions in "private". The schema is not exposed by the API, and the helpers only answer
--    questions about the person asking.
grant usage on schema private to authenticated;

-- 1. Who can open a facility: admin and purchaser see all, site_staff only the ones they are assigned to (same as public.sites).
create function private.can_open_site(requested_site_id bigint)
returns boolean language sql stable set search_path to ''
as $function$
  select private.has_role('admin') or private.has_role('purchaser')
      or (private.has_role('site_staff') and private.is_assigned_site(requested_site_id));
$function$;

-- 2. One row per facility that has a live layout. Sizes are in feet. version goes up by one on every live change.
create table public.facility_layouts (
  site_id bigint primary key references public.sites (site_id) on delete cascade,
  floor_w numeric(6,2) not null check (floor_w between 10 and 500),
  floor_h numeric(6,2) not null check (floor_h between 10 and 500),
  version integer not null default 1,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 3. The live layout: one row per thing on the floor. x and y are the top-left corner, in feet.
--    kennel_key is the kennel number in lower case (blank for yards and hallways). It stops two kennels sharing a number.
--    door_side is the wall the door is on. door_end is where along that wall: start = left or top, end = right or bottom.
--    "deferrable" lets two kennels swap numbers in one save.
create table public.layout_items (
  item_id uuid primary key,
  site_id bigint not null references public.facility_layouts (site_id) on delete cascade,
  kind text not null check (kind in ('regular', 'luxury', 'barber', 'utility', 'yard', 'hallway')),
  label text not null default '' check (length(label) <= 40),
  x numeric(6,2) not null check (x >= 0),
  y numeric(6,2) not null check (y >= 0),
  w numeric(6,2) not null check (w >= 1),
  h numeric(6,2) not null check (h >= 1),
  door_side text check (door_side in ('top', 'right', 'bottom', 'left')),
  door_end text check (door_end in ('start', 'end')),
  kennel_key text generated always as (case when kind in ('yard', 'hallway') then null else lower(btrim(label)) end) stored,
  constraint kennel_needs_door check ((kind in ('yard', 'hallway')) = (door_side is null) and (door_side is null) = (door_end is null)),
  constraint kennel_needs_number check (kennel_key is null or kennel_key <> ''),
  constraint kennel_number_once unique (site_id, kennel_key) deferrable initially immediate
);

-- 4. Proposed layouts from people who are not admins. The coming task list reads the pending rows.
create table public.layout_requests (
  request_id bigint generated always as identity primary key,
  site_id bigint not null references public.sites (site_id) on delete cascade,
  floor_w numeric(6,2) not null,
  floor_h numeric(6,2) not null,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  base_version integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  submitted_by uuid default auth.uid() references auth.users (id) on delete set null,
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (length(review_note) <= 500)
);
create index layout_requests_site on public.layout_requests (site_id);
create unique index layout_requests_one_pending on public.layout_requests (site_id, submitted_by) where status = 'pending';

-- 4b. Unfinished work: one private draft per person per facility. Nobody else can read it, admins included.
create table public.layout_drafts (
  site_id bigint not null references public.sites (site_id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  floor_w numeric(6,2) not null,
  floor_h numeric(6,2) not null,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  base_version integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (site_id, user_id)
);

-- 5. Row-level security.
alter table public.facility_layouts enable row level security;
alter table public.layout_items enable row level security;
alter table public.layout_requests enable row level security;
alter table public.layout_drafts enable row level security;

create policy admin_all_facility_layouts on public.facility_layouts for all to authenticated
  using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy purchaser_read_facility_layouts on public.facility_layouts for select to authenticated
  using ((select private.has_role('purchaser')));
create policy site_staff_read_facility_layouts on public.facility_layouts for select to authenticated
  using ((select private.has_role('site_staff')) and private.is_assigned_site(site_id));

create policy admin_all_layout_items on public.layout_items for all to authenticated
  using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
create policy purchaser_read_layout_items on public.layout_items for select to authenticated
  using ((select private.has_role('purchaser')));
create policy site_staff_read_layout_items on public.layout_items for select to authenticated
  using ((select private.has_role('site_staff')) and private.is_assigned_site(site_id));

create policy admin_read_layout_requests on public.layout_requests for select to authenticated
  using ((select private.has_role('admin')));
create policy admin_review_layout_requests on public.layout_requests for update to authenticated
  using ((select private.has_role('admin'))) with check ((select private.has_role('admin')));
-- Purchasers and site staff: send a request, see their own, and withdraw their own while it is still waiting.
create policy sender_read_own_layout_requests on public.layout_requests for select to authenticated
  using (submitted_by = (select auth.uid()) and private.can_open_site(site_id));
create policy sender_add_layout_requests on public.layout_requests for insert to authenticated
  with check (submitted_by = (select auth.uid()) and status = 'pending' and reviewed_by is null and reviewed_at is null
              and review_note is null and private.can_open_site(site_id));
create policy sender_withdraw_layout_requests on public.layout_requests for update to authenticated
  using (submitted_by = (select auth.uid()) and status = 'pending' and private.can_open_site(site_id))
  with check (submitted_by = (select auth.uid()) and status = 'withdrawn' and reviewed_by is null and reviewed_at is null
              and review_note is null);

-- Drafts, for all three roles: your own only, and only for a facility you can open.
create policy own_layout_drafts on public.layout_drafts for all to authenticated
  using (user_id = (select auth.uid()) and private.can_open_site(site_id))
  with check (user_id = (select auth.uid()) and private.can_open_site(site_id));

-- 6. Table permissions. Nothing for anon. A request's layout cannot be edited after it is sent (only its status can change),
--    so an admin always approves exactly what they looked at.
revoke all on public.facility_layouts, public.layout_items, public.layout_requests, public.layout_drafts from anon, authenticated;
grant select, insert, update, delete on public.facility_layouts, public.layout_items, public.layout_drafts to authenticated;
grant select, insert on public.layout_requests to authenticated;
grant update (status, reviewed_by, reviewed_at, review_note) on public.layout_requests to authenticated;

-- 7. Make a layout live. Runs with the caller's own rights, so row-level security still applies: only an admin gets through.
--    Existing things keep their item_id, so dogs can be linked to a kennel later without losing the link when it moves.
create function private.apply_layout(p_site_id bigint, p_floor_w numeric, p_floor_h numeric, p_items jsonb)
returns integer language plpgsql set search_path to ''
as $function$
declare v integer; n integer;
begin
  if jsonb_array_length(p_items) > 500 then raise exception 'A layout can hold up to 500 items.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as i(x numeric, y numeric, w numeric, h numeric)
             where i.x + i.w > p_floor_w + 0.01 or i.y + i.h > p_floor_h + 0.01) then
    raise exception 'Something sits outside the floor. Move it inside or make the floor bigger.';
  end if;

  insert into public.facility_layouts as f (site_id, floor_w, floor_h, updated_by)
  values (p_site_id, p_floor_w, p_floor_h, (select auth.uid()))
  on conflict (site_id) do update
    set floor_w = excluded.floor_w, floor_h = excluded.floor_h, version = f.version + 1,
        updated_by = excluded.updated_by, updated_at = now()
  returning f.version into v;

  delete from public.layout_items as li
  where li.site_id = p_site_id
    and not exists (select 1 from jsonb_to_recordset(p_items) as i(item_id uuid) where i.item_id = li.item_id);

  insert into public.layout_items as li (item_id, site_id, kind, label, x, y, w, h, door_side, door_end)
  select i.item_id, p_site_id, i.kind, btrim(coalesce(i.label, '')), i.x, i.y, i.w, i.h, i.door_side, i.door_end
  from jsonb_to_recordset(p_items) as i(item_id uuid, kind text, label text, x numeric, y numeric, w numeric, h numeric,
                                             door_side text, door_end text)
  on conflict (item_id) do update
    set kind = excluded.kind, label = excluded.label, x = excluded.x, y = excluded.y, w = excluded.w, h = excluded.h,
        door_side = excluded.door_side, door_end = excluded.door_end
    where li.site_id = p_site_id;
  get diagnostics n = row_count;
  if n <> jsonb_array_length(p_items) then raise exception 'The layout could not be saved. Refresh and try again.'; end if;
  return v;
end;
$function$;

-- 8. The Save button. Admin: goes live. Anyone else who can open the facility: becomes a request (replacing their earlier waiting one).
--    p_base_version is the version the person started from, so nobody overwrites a change they have not seen.
create function public.save_layout(p_site_id bigint, p_floor_w numeric, p_floor_h numeric, p_items jsonb, p_base_version integer)
returns jsonb language plpgsql set search_path to ''
as $function$
declare v integer;
begin
  if private.can_open_site(p_site_id) is not true then raise exception 'You do not have permission to do that.'; end if;
  if private.has_role('admin') then
    perform 1 from public.sites where site_id = p_site_id for update;   -- one save at a time per facility
    select version into v from public.facility_layouts where site_id = p_site_id;
    if coalesce(v, 0) <> p_base_version then
      raise exception 'Someone else changed this layout while you were editing.';
    end if;
    return jsonb_build_object('result', 'saved', 'version', private.apply_layout(p_site_id, p_floor_w, p_floor_h, p_items));
  end if;
  if jsonb_array_length(p_items) > 500 then raise exception 'A layout can hold up to 500 items.'; end if;
  update public.layout_requests set status = 'withdrawn'
  where site_id = p_site_id and submitted_by = (select auth.uid()) and status = 'pending';
  insert into public.layout_requests (site_id, floor_w, floor_h, items, base_version)
  values (p_site_id, p_floor_w, p_floor_h, p_items, p_base_version);
  return jsonb_build_object('result', 'sent');
end;
$function$;

-- 9. Approve or send back a request. Admin only. p_current_version is the live version the admin was looking at.
create function public.review_layout(p_request_id bigint, p_approve boolean, p_current_version integer, p_note text default null)
returns jsonb language plpgsql set search_path to ''
as $function$
declare r public.layout_requests; v integer;
begin
  if private.has_role('admin') is not true then raise exception 'Only an admin can review a layout.'; end if;
  select * into r from public.layout_requests where request_id = p_request_id for update;
  if r.request_id is null or r.status <> 'pending' then raise exception 'That request is no longer waiting. Refresh the page.'; end if;
  if p_approve then
    perform 1 from public.sites where site_id = r.site_id for update;
    select version into v from public.facility_layouts where site_id = r.site_id;
    if coalesce(v, 0) <> p_current_version then
      raise exception 'The live layout changed while you were looking. Refresh the page and check it again.';
    end if;
    perform private.apply_layout(r.site_id, r.floor_w, r.floor_h, r.items);
  end if;
  update public.layout_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = nullif(btrim(p_note), '')
  where request_id = p_request_id;
  return jsonb_build_object('result', case when p_approve then 'approved' else 'rejected' end);
end;
$function$;

revoke all on function private.can_open_site(bigint), private.apply_layout(bigint, numeric, numeric, jsonb),
  public.save_layout(bigint, numeric, numeric, jsonb, integer), public.review_layout(bigint, boolean, integer, text) from public, anon;
grant execute on function private.can_open_site(bigint), private.apply_layout(bigint, numeric, numeric, jsonb),
  public.save_layout(bigint, numeric, numeric, jsonb, integer), public.review_layout(bigint, boolean, integer, text) to authenticated;

-- 10. Kennels per facility, for the home page boxes. Yards and hallways are not kennels.
create view public.facility_kennel_counts with (security_invoker = true) as
select site_id, count(*)::integer as kennels
from public.layout_items
where kind not in ('yard', 'hallway')
group by site_id;
revoke all on public.facility_kennel_counts from anon, authenticated;
grant select on public.facility_kennel_counts to authenticated;
