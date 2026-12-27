# Security review: Dog Kennel Assignment

Supabase project: Dog Kennel Assignment (`mdrmtmlysnpugejpkyzc`). Review date: Dec 25, 2026.
Structure only. No secrets, no real rows, no staff names or usernames in this file.

## Checks done
| Check | Result |
|---|---|
| Supabase security advisor | No lints |
| Row-level security on every public table (`profiles`, `sites`, `site_assignments`) | On for all three |
| Policies per role (admin, purchaser, site_staff) | Match the order tracker (README section 6 pattern) |
| Anonymous role (`anon`) table grants | Found: full access granted by default. Fixed in migration 002 (all revoked) |
| `TRUNCATE`, `REFERENCES`, `TRIGGER` for `authenticated` | Found: granted by default. Revoked in migration 002 |
| Helper functions `private.has_role`, `private.is_assigned_site` | SECURITY DEFINER, with `search_path` set to empty |

## Findings and fixes
1. **Anonymous full grants (fixed, 002).** RLS blocked anonymous reads and writes, but `TRUNCATE` ignores RLS. Revoked.
2. **Authenticated `TRUNCATE`/`REFERENCES`/`TRIGGER` (fixed, 002).** Revoked. Logged-in users keep `SELECT`, `INSERT`, `UPDATE`, `DELETE`, which RLS then filters.

3. **Layout tables (006, applied Dec 27 2026).** `facility_layouts`, `layout_items`, `layout_requests`, `layout_drafts`: RLS on, no `anon` access, no `TRUNCATE`. Only an admin can change a live layout. A sent request cannot be edited, only withdrawn. A draft is readable only by its owner. Checked on a local Postgres with each role; on the live project, RLS and grants were confirmed and an admin save was tested and rolled back. Security advisor: only the leaked-password warning. `authenticated` gets `USAGE` on schema `private` so the save functions can call the role helpers.
4. **`dogs`, `stays` and `dog_stay_summary` (003) let `authenticated` `TRUNCATE`.** `TRUNCATE` ignores RLS. Fixed in migration 007 (applied Dec 27 2026).
5. **Dogs in kennels (007, applied Dec 27 2026).** `feeding`: RLS on, everyone signed in reads, admin changes. `site_staff` can now read a dog and its visits only when a visit is in a kennel at a facility they are assigned to. `delete_layout` is SECURITY DEFINER in the unexposed `private` schema: admin only, needs a password sign-in within the last 2 minutes (from the session's `amr`), and direct deletes on `facility_layouts` are revoked. Checked on a local Postgres with each role.

6. **Check-in and pickup (008, applied Dec 27 2026).** `find_dogs`, `check_in`, `check_out`: SECURITY DEFINER in `private`, each first checks that the person is an admin or staff assigned to that facility. No new table grants, so staff still cannot write `dogs` or `stays` directly. A staff member who types two or more letters sees matching dogs from any facility (name, birthday, feeding, medicine). Checked on a local Postgres with each role.
7. **Dog photos (009).** Private bucket, images only, 2 MB. Admin, purchaser and site_staff can see them; admin adds anywhere, site_staff only for their own facility; only an admin deletes. `check_in` accepts only a photo already uploaded to that facility's folder.
8. **Exit checklist (010).** `exit_checklist`: admin changes, purchaser and site_staff read. `stay_checks`: read only; written by `set_check`, which checks admin or assigned staff and that the dog is leaving. `check_out` now refuses while a step is unticked. No `anon` access.
9. **Siblings (011).** New column `dogs.family_id`; existing row-level security covers it. `check_in_together`, `find_siblings` and `remove_sibling` check admin or assigned staff; the per-dog helper is not callable by users.
10. **Utility kennels (012).** A trigger on `stays` refuses a dog in a utility kennel, whoever writes it. No new grants; the function is not callable.

## Still to decide / do
- Users are not created yet. Passwords and sign-in are not tested in this project.
- Test RLS per role once there are test accounts: admin, purchaser, site_staff, and a site_staff user with no assignment.
- Add a policy and this table row for every new table. A new table needs RLS on and no default `anon` grant.
- Edge Functions: none yet. If one is added, its secrets go in Supabase function secrets, never in git.
