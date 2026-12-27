-- WHAT: a dog can never be placed in a utility kennel.
-- WHY: Dean's request: those kennels are not for dogs, and trying should be blocked. The page blocks it too, but hiding a button is not security.
-- SOURCE: Dean's request, Dec 27 2026. Decision K28.
-- HOW: a trigger on stays, so it covers every way in: check-in, siblings, and an admin changing the table directly.
--      Dogs already in one stay there and can be checked out; nobody new can be added.
-- ACCESS: no new tables or grants. The trigger function cannot be called by anyone.
-- Rollback: drop trigger stays_no_utility on public.stays; drop function private.no_dogs_in_utility();

create function private.no_dogs_in_utility() returns trigger
language plpgsql security definer set search_path to ''
as $function$
begin
  if tg_op = 'UPDATE' and new.kennel_id is not distinct from old.kennel_id then return new; end if;
  if exists (select 1 from public.layout_items where item_id = new.kennel_id and kind = 'utility') then
    raise exception 'Dogs cannot be placed in a utility kennel.';
  end if;
  return new;
end;
$function$;
revoke all on function private.no_dogs_in_utility() from public, anon, authenticated;

create trigger stays_no_utility before insert or update of kennel_id on public.stays
  for each row execute function private.no_dogs_in_utility();
