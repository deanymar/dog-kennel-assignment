# Dog Kennel Assignment

Kennel assignment app for The Dog Stop. Plain HTML, CSS and JavaScript on GitHub Pages, with a Supabase database. Separate from the order tracker (`deanymar/dog-stop-inventory`) and its Supabase project.

**Kennels, in detail:** [docs/KENNELS.md](docs/KENNELS.md)

## What it does
- One box per facility with its address and kennel count.
- A top-down layout editor: drag in kennels, yards and hallways.
- Drafts save by themselves. An admin's save goes live; anyone else's waits for approval.
- Staff, roles and facility access (account creation is not working yet, see the end of that doc).

## Where things are
- **Supabase project:** Dog Kennel Assignment (`mdrmtmlysnpugejpkyzc`, us-east-2). Its URL is in `config.js`.
- **Pages:** `index.html` and `facility.html` (facilities and layouts), `people.html` (staff and roles), `account.html` (your account).
- **Facility code:** `facilities.js`, `layout.js`, `facilities.css`.
- **Shared code:** `app.js` (helpers used by every page), `style.css` (look and feel), `config.js` (project URL and publishable key only).
- **Rules:** `CLAUDE.md` (working rules), `CONTRIBUTING.md` (branches and deploys), `DESIGN.md` (visual rules).
- **Database:** `supabase/migrations/` (plain SQL, applied in order). `supabase/SECURITY_REVIEW.md` (security checks and fixes).

## Run and test
- Locally: `npx serve .` from the repo root, then open the address it prints. It uses the **live** database.
- Checks: `cd tests && npm test`.

## Status (Dec 27, 2026)
- [x] Project created in Supabase.
- [x] Core people and admin tables with row-level security (migration 001).
- [x] Anonymous access and dangerous table privileges removed (migration 002).
- [x] Dogs and stays tables with row-level security and the dog_stay_summary view (migration 003, applied Dec 25 2026).
- [x] Optional dog photo path column (migration 004, applied Dec 25 2026). Private bucket `dog-photos` added by migration 009.
- [x] Security advisor: one warning (leaked-password protection is off).
- [x] Order-tracker links removed from the top bar (only People and Account remain). Page content still to test against the new project.
- [x] First admin account created in Supabase (Dec 25 2026) and set to admin on the profiles table.
- [x] Facility address column (migration 005, applied Dec 27 2026).
- [x] Facility layouts: live layout, requests waiting for approval, private drafts (migration 006, applied Dec 27 2026).
- [ ] Task list for admins, showing layouts waiting for approval (today they show as a banner on the facility).
- [x] Dogs in kennels: hover card, feeding codes, medicine flag, full count, delete a layout with your password (migration 007, applied Dec 27 2026).
- [x] Check a dog in on an empty kennel and mark it picked up (migration 008, applied Dec 27 2026).
- [x] How to use walkthrough.
- [x] Upload or paste a dog photo at check-in (migration 009).
- [ ] Role tests for admin, purchaser and site_staff.

## Decisions
| # | Date | Decision |
|---|---|---|
| K1 | Dec 25 2026 | Separate Supabase project and repo from the order tracker. No shared data. |
| K2 | Dec 25 2026 | People and access use the same roles as the order tracker: admin, purchaser, site_staff. |
| K3 | Dec 25 2026 | Database structure is copied; no rows are. Staff re-created in the new project. |
| K4 | Dec 25 2026 | Anonymous role gets no table access. Row-level security is the real protection. |
| K5 | Dec 25 2026 | Top bar shows only People (admins) and Account. Order-tracker nav, the Tasks badge and its count query are removed. Header now reads Dog Kennel Assignment. Changed Dec 27 2026 (K14): the menu is always a hamburger, and it has a Facilities link on every page. |
| K6 | Dec 25 2026 | Only index, People and Account stay. Order, SKU, supplier, product-group, usage and task code is removed from app.js, since those tables do not exist in this project. |
| K7 | Dec 25 2026 | Dogs and stays are separate tables. Kennel is blank on stays until the kennels table exists; then populate stays.kennel_id and add the foreign key in the same migration. |
| K8 | Dec 27 2026 | Facility address is a nullable text column on the existing sites table (migration 005). The table keeps its name for now; the UI calls each row a facility. Renaming the table is a separate decision. |
| K9 | Dec 27 2026 | Anyone who can open a facility may draw its layout. An admin's save goes live. Anyone else's save waits as a request until an admin approves it or sends it back. The database enforces this. Kennel numbers are unique within a facility. |
| K10 | Dec 27 2026 | On the layout every kennel is a red square with a yellow door (Dean's choice). Types are told apart by icon and word: luxury has a gold border, barber is dark red, utility is dark. |
| K11 | Dec 27 2026 | index.html and facility.html are one screen (facilities.js), so clicking between them has no page load. Unfinished layouts save by themselves as a private draft on the person's account. |
| K12 | Dec 27 2026 | Hovering (or tapping) a kennel shows the dog in it as a driver's-license card, or Empty. Feeding uses the codes from work (SID, BID, TID, FF), kept in the table `feeding`; the code shows and its meaning appears on hover. Staff may read dogs only at facilities they are assigned to. |
| K13 | Dec 27 2026 | Deleting a whole layout is for admins, needs the password typed again (checked by the database too), and is refused while a dog is in one of its kennels. |
| K15 | Dec 27 2026 | Click an empty kennel to check a dog in, on a blank card laid out like the dog card (a driver's license). Typing the name of a dog already on file fills in its last name, birthday, feeding and medicine; everything can be changed. One dog per kennel for now. |
| K16 | Dec 27 2026 | Admins, and staff at their own facilities, can check in and mark picked up. Pickup asks first and takes the time from the database. |
| K17 | Dec 27 2026 | A How to use button walks through the real screens step by step. Nothing can be changed while it runs. |
| K18 | Dec 27 2026 | A dog photo can be chosen, dragged in or pasted at check-in. Photos are private and shrunk before upload. Clicking outside the check-in card closes it and keeps what was typed; Cancel clears it. |
| K19 | Dec 27 2026 | One exit checklist, edited by an admin on the Admin page, is used for every dog leaving today or overdue. |
| K20 | Dec 27 2026 | Ticking the last step checks the dog out, with no other button. A dog cannot be picked up with a step unticked. "Leaving today" handles an early pickup. |
| K21 | Dec 27 2026 | A Today page shows dogs here, leaving, overdue, arrived and gone home. |
| K22 | Dec 27 2026 | A kennel takes up to 4 dogs, added with Add sibling. Dogs that share a kennel are remembered as siblings, and picking one adds the others to the form. Each keeps its own exit checklist. Remove permanently breaks a sibling link and keeps the dog. |
| K23 | Dec 27 2026 | Dogs sharing a kennel share check-in and check-out dates. Different dates need a confirmation, and Leaving today moves them all. |
| K24 | Dec 27 2026 | One exit checklist per kennel: dogs that share it go home together. The Today page opens the same dog card from its kennel links. |
| K25 | Dec 27 2026 | Every page has its own How to use, and so does the layout editor. Steps say plainly when something is not switched on yet. |
| K26 | Dec 27 2026 | The Today numbers filter the dogs and facilities below. A kennel link goes to that kennel with its card open. |
| K27 | Dec 27 2026 | Get started is offered on the Facilities page to anyone who has not used or closed it in that browser, not only when there are no facilities, because a new person at a set-up facility needs it most. With no facilities it shows the setup steps instead. |
| K29 | Dec 27 2026 | Full tutorial, on the Facilities page only, goes through every page this person can open, for a new manager on a shared login. |
| K28 | Dec 27 2026 | Dogs cannot be placed in utility kennels. The database refuses it (012), and the page says so. |
| K30 | Dec 27 2026 | A dog can be marked VIP, and its kennel says VIP. The flag stays with the dog. Staff and admins set it on the check-in form or the dog's card. |

## Working notes
- Every database change is a numbered migration in `supabase/migrations/`, added to git on the day it is applied.
- Keep this README current: update Status and Decisions in the same change as the work.
