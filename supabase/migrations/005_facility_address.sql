-- WHAT: optional street address for each facility. Adds a nullable text column to public.sites.
-- WHY: the facility list on the home page shows an address for each facility.
-- DECISION: K8 (Dec 27 2026). The table keeps its name, sites, for now. The UI calls each row a facility.
-- SOURCE: Dean's request, Dec 27 2026.
-- Additive only: nothing reads or writes the new column yet, so the live site is not affected.
-- Rollback: alter table public.sites drop column if exists address;

alter table public.sites add column if not exists address text;
