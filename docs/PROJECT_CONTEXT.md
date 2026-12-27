# Project context: Dog Kennel Assignment (The Dog Stop)

> Snapshot from Dec 25 2026, kept for background. For how the app works now, read [KENNELS.md](KENNELS.md).

Paste this file into a new Claude project as context. It describes the app, how we work, and where things stand as of Dec 25, 2026.

## 1. Who and what
- **Owner:** Dean Marko. Data and pricing analyst, strong SQL, not a full-time web developer. Explain trade-offs briefly. Dean likes short, direct, informal answers and candid assessments over praise.
- **App:** kennel assignment for The Dog Stop (dog kennel assignment, staff roles, sites). Separate from the order tracker app. They share no data and no Supabase project.
- **Repo:** `deanymar/dog-kennel-assignment` (private, `main` = production via GitHub Pages).
- **Supabase project:** Dog Kennel Assignment, id `mdrmtmlysnpugejpkyzc`, us-east-2, free org "Deans Projects".

## 2. Stack (keep it simple)
- Plain HTML, CSS and JavaScript. No build step, no npm for the app, no framework. Hosted on GitHub Pages from the repo root.
- Supabase: Postgres, Auth, Row Level Security. Edge Functions only if needed (none yet).
- CDN libraries, pinned versions. No new CDNs without asking.
- Files: `people.html` (staff and roles), `account.html` (sign-in and account), `app.js` (shared helpers, used by every page), `style.css`, `config.js` (project URL and publishable key only), `DESIGN.md`, `CONTRIBUTING.md`, `CLAUDE.md`, `README.md`, `supabase/`.
- Secret keys never go in the repo. Only the publishable key goes in `config.js`.

## 3. Database (current state)
Migrations applied in order:
- **001_core_people_admin:** `profiles` (user_id -> auth.users; display_name, role in admin/purchaser/site_staff, username, first/last name, position, employment_date, is_active, last_login), `sites` (site_id, name, site_notes, is_active, site_code unique, lowercase letters/digits/hyphens), `site_assignments` (user_id + site_id). Helper functions `private.has_role(text)`, `private.is_assigned_site(bigint)` (SECURITY DEFINER, empty search_path), `public.is_valid_timezone(text)`. RLS on all three tables.
- **002_lock_down_grants:** anon has no access to these tables. Authenticated users lose TRUNCATE, REFERENCES and TRIGGER.

Access rules (RLS):
- **admin:** full access to profiles, sites and site_assignments.
- **purchaser:** read-only on sites and site_assignments.
- **site_staff:** reads only sites they are assigned to, and only their own assignment rows. Reads own profile only.
- Hiding a button is not security. Every new table needs RLS on, policies for admin, purchaser and site_staff, and no anon grant.

Not copied from the order tracker: any rows, any order or inventory tables. Staff are re-created in the new project.

## 4. Working rules
- Before any change: say what it is, where it goes, deploy order, and risks. Recommend one option, then build.
- Never commit to `main`. Branches `<type>/<kebab-name>` (feature, fix, db, security, docs, chore, hotfix). Conventional Commit messages. Squash-merge. Dean merges.
- Ask Dean before any database change. Explain each migration in plain words. Migrations are numbered plain SQL in `supabase/migrations/`.
- Every file starts with a WHAT / WHY / SOURCE header with a date tag.
- Never use `alert()`, `confirm()` or `prompt()`. Use `msg()` for green/red notices and `ask()` for confirmations.
- Escape user and database text with `H()`. Show errors in plain English through `nice()`, never raw Postgres text.
- Keep README.md current: update Status and Decisions in the same change as the work.

## 5. Design rules (summary; full detail in DESIGN.md)
- Colours only as CSS variables (`var(--token)`). No hard-coded hex or `#fff`.
- Form fields 16px. 44px tap targets on phones. Status always shows a word, not just a colour.
- No gradients, glass effects, emoji icons, all-caps labels or entrance animations.
- Check 360, 390, 768 and 1200px widths, in light and dark. Serve locally with `npx serve .`.
- The palette is a proposal until Dean approves it. Don't change colours without that.

## 6. Status (Dec 25, 2026)
- Done: Supabase project created. Core people and admin tables with RLS (001). Anon access and dangerous privileges removed (002). Supabase security advisor: no lints. Repo scaffolded and pushed.
- Not done: copied pages are not tested against the new project. They still link to order-tracker pages that aren't in this repo. No first admin account yet. Role tests for admin, purchaser and site_staff not run. Kennel tables not designed.

## 7. Decisions so far
- K1: separate Supabase project and repo from the order tracker. No shared data.
- K2: roles match the order tracker: admin, purchaser, site_staff.
- K3: database structure copied, no rows. Staff re-created in the new project.
- K4: anon gets no table access. Row-level security is the real protection.

## 8. Open questions for Dean
- What kennel data is tracked: animals, kennels, stays, assignments, dates, notes?
- Who sees what, by role?
- Do you want the order tracker's people and sites pages carried over as-is, or redesigned?

## 9. Next steps
1. Remove order-tracker links from copied pages and test people and account screens against the new project.
2. Create the first admin account and test each role's access.
3. Draft kennel tables as a numbered migration for Dean to review before it's applied.
