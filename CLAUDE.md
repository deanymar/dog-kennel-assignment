# CLAUDE.md

Dog Kennel Assignment app for The Dog Stop. Working rules copied from the order tracker (Dec 2026).
Owner: Dean (pricing/data analyst, strong SQL, not a full-time web dev). Explain trade-offs briefly; don't over-engineer.

## Read before changing anything
- `CONTRIBUTING.md`: branching, where each kind of change goes, deploy order, PR rules.
- `DESIGN.md`: read it before ANY visual change. Its palette is a proposal until Dean approves it.
- The order tracker's `README.md` and `CODE_MAP.md` are NOT copied here. Their decisions and business rules do not apply to kennel assignment unless Dean says so.

## Stack (keep it simple)
- Static site: plain HTML/CSS/JS, no build step, no npm, no framework. Hosted on GitHub Pages from the `main` root.
- Supabase: Postgres + Auth + Row Level Security. Edge Functions in `supabase/functions/` only if needed.
- Libraries from CDNs, pinned versions. No new CDNs without asking.

## Database
- Project: Dog Kennel Assignment (`mdrmtmlysnpugejpkyzc`), separate from the order tracker's project.
- Migrations are plain SQL in `supabase/migrations/NNN_name.sql`. Ask Dean before any database change.
- Database first (Dean, Dec 27 2026): get his yes, apply the migration to the live project, then push the pull request that needs it, with the migration file in it. Never leave a PR open whose page needs a change that is not applied.
- Any new table needs RLS on, plus policies for admin, purchaser and site_staff. Hiding a button is not security.
- Applied to the live project: 001 to 011. How it all fits: `docs/KENNELS.md`.
- Structure only in git: no secrets, no real rows, no staff names or usernames.

## Hard rules
- Never `alert()`, `confirm()`, `prompt()`. Use `ask()` and `msg()`.
- Colours only as `var(--token)`, no hard-coded hex. 16px form fields, 44px tap targets on phones.
- Never put a secret in any file. Only the publishable key goes in `config.js`.
- Escape user and database text with `H()`. Errors go through `nice()` in plain English.
- Every file starts with a WHAT / WHY / SOURCE header with a date tag.
- Every change a user can see also updates that page's How to use steps in `tour.js`; a new page gets its own (Dean, Dec 27 2026).

## Git
- Never commit straight to `main`. Branches `<type>/<kebab-name>`. Conventional Commit messages. Squash-merge.
- Dean merges and runs database changes.
