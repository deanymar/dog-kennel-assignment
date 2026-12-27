-- WHAT: dogs (identity) and stays (one row per visit) for the Dog Stop.
-- WHY: a dog can board many times; each visit needs its own dates, items and kennel.
-- SOURCE: Dean's dog list spec, Dec 25 2026.
-- Applied to Supabase project Dog Kennel Assignment (mdrmtmlysnpugejpkyzc) as migration 003_dogs_and_stays. [Dec 25 2026]
-- Rollback: drop view public.dog_stay_summary; drop table public.stays; drop table public.dogs;
-- TODO: stays.kennel_id is blank until the kennels table exists.
--       When kennels exist: populate stays.kennel_id, then add a foreign key to kennels.

create table public.dogs (
  dog_id bigint generated always as identity primary key,
  first_name text not null,
  last_name text,
  date_of_birth date,
  created_at timestamptz not null default now()
);

create table public.stays (
  stay_id bigint generated always as identity primary key,
  dog_id bigint not null references public.dogs(dog_id) on delete restrict,
  kennel_id bigint,
  check_in_date date not null,
  check_out_date date,
  actual_check_in timestamptz,
  actual_check_out timestamptz,
  brought_items text[] not null default '{}',
  created_at timestamptz not null default now(),
  constraint stay_out_after_in
    check (check_out_date is null or check_out_date >= check_in_date)
);

create view public.dog_stay_summary with (security_invoker = true) as
select
  s.stay_id,
  s.dog_id,
  s.check_in_date,
  s.check_out_date,
  case when s.check_out_date is null
       then current_date - s.check_in_date
       else s.check_out_date - s.check_in_date end as days_with_us,
  case when s.check_out_date is not null and current_date > s.check_out_date
       then current_date - s.check_out_date else 0 end as days_over_check_out,
  count(*) over (partition by s.dog_id) as times_boarded
from public.stays s;

revoke all on public.dogs, public.stays, public.dog_stay_summary from anon;

alter table public.dogs enable row level security;
alter table public.stays enable row level security;

create policy dogs_admin_all on public.dogs for all to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));
create policy dogs_purchaser_read on public.dogs for select to authenticated
  using (private.has_role('purchaser'));

create policy stays_admin_all on public.stays for all to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));
create policy stays_purchaser_read on public.stays for select to authenticated
  using (private.has_role('purchaser'));
