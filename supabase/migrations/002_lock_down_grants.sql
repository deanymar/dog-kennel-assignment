-- WHAT: remove default table grants that RLS does not cover.
-- WHY: TRUNCATE, REFERENCES and TRIGGER bypass or sit outside row-level security. Supabase grants all of these to anon by default.
-- anon gets no access at all: no policy lets anon read or write these tables.
-- Applied to Supabase project Dog Kennel Assignment (mdrmtmlysnpugejpkyzc) as migration 002_lock_down_grants. [Dec 25 2026]
revoke all on public.profiles, public.sites, public.site_assignments from anon;
revoke truncate, references, trigger on public.profiles, public.sites, public.site_assignments from authenticated;
