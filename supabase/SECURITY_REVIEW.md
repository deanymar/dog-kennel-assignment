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

## Still to decide / do
- Users are not created yet. Passwords and sign-in are not tested in this project.
- Test RLS per role once there are test accounts: admin, purchaser, site_staff, and a site_staff user with no assignment.
- Add a policy and this table row for every new table. A new table needs RLS on and no default `anon` grant.
- Edge Functions: none yet. If one is added, its secrets go in Supabase function secrets, never in git.
