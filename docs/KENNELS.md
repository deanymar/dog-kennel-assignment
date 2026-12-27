# Kennels: how they work

WHAT: everything about kennels in this app: the types, building a facility layout, saving and approving it, and how it is stored.
WHY: so Dean, staff with a question, or the next person changing the code has one place to look. Written Dec 27 2026. Keep it current
in the same change as the code. Decisions (K1, K2 ...) are listed in the [README](../README.md).

> **Current state:** migration 006 (layouts) was applied to the live database on Dec 27 2026.

![Layout editor](images/layout-editor.png)

*Screenshots use made-up test data.*

## 1. The kennel types

| Type | Starting size (ft) | How it looks |
|---|---|---|
| Regular kennel | 4 x 6 | red, yellow door |
| Luxury kennel | 6 x 8 | red, gold border, yellow door |
| Barber kennel | 4 x 4 | dark red, yellow door |
| Utility kennel (never for dogs) | 4 x 4 | near-black, yellow door |
| Yard (not a kennel) | 20 x 14 | dashed outline |
| Hallway (not a kennel) | 24 x 4 | plain grey |

Each type also has its own icon and word, so they can be told apart without colour. The sizes are only starting points: every item
can be resized. A new one copies the size and door of the last one of the same type.

**Kennel numbers.** Each kennel has a number or name (`12`, `A9`, `Suite A`). New ones take the next free one (`9` to `10`, `A9` to
`A10`). No two kennels in a facility can share one, ignoring capitals, and none can be blank. Yards and hallways do not need one.

**Kennel count.** The home page counts the four kennel types in the saved layout. "Full" counts kennels with a dog that has arrived and
has not been picked up. Two dogs in one kennel count as one full kennel.

## 2. Build a layout, step by step

1. Home page, click the facility, then **Start the layout** (or **Edit layout**).
2. With nothing selected, set the floor's width and depth in feet (starts at 80 x 50).
3. Press **+ Add**, set **How many**, then click a type, or drag one to the exact spot.
4. For a row or a block: select the kennels and drag one of the round **+** buttons. New ones are numbered on from the last.
5. To renumber a row: select it, type the first number under **Number them from**, press **Renumber**.
6. Hover a kennel to flip its door, turn it, copy it or delete it.
7. **Save layout** (admin) or **Send for approval** (everyone else). **Save draft** to finish later.

A dashed red outline means two kennels overlap, or one has a missing or repeated number. Overlaps are allowed; bad numbers block saving.

## 3. Editor controls

| Action | Mouse / touch | Keyboard |
|---|---|---|
| Add | + Add, then click or drag a type | |
| Fill a row or block | drag a round + | |
| Select several | drag over empty floor, Shift-click | Ctrl+A |
| Stretch a yard or hallway | drag any side (hover to see the bars) | |
| Resize anything | select it, drag a corner | |
| Move | drag (snaps; hold Alt for free) | arrows (Shift = 5 ft) |
| Turn, duplicate, delete | buttons on hover | R, Ctrl+D, Delete |
| Undo, redo | buttons | Ctrl+Z, Ctrl+Y |

On a touch screen, tap to select, then drag.

**Snap** (on by default): things you drag line up with their neighbours' edges and centres, or with the nearest whole foot, and a thin
line shows what they lined up with. Off: they stay exactly where you let go. Holding Alt turns it off for one drag.

**Turning** goes around the kennel's middle. Next to a wall it is pushed back onto the floor, but four turns always bring it back.

### Photos and closing the check-in card

- Click the photo box to choose a file, drag a picture onto the card, or copy a picture and press Ctrl+V (Cmd+V). Phones use **Paste photo**.
- The picture is shrunk to 900 pixels and saved in the private bucket `dog-photos` when you press Check in.
- Click outside the card to close it. What you typed comes back when you click that kennel again. **Cancel** clears it.

### Siblings

- Dogs in one kennel share dates. Adding a sibling copies them, different dates ask "Are you sure?", and **Leaving today** moves them all.
- Each dog in a shared kennel has its own tab, on the dog card and on the check-in card.
- **+ Add sibling** on the check-in card adds a second dog (up to 4). One Check in saves them all.
- On a kennel that already has a dog, the same button is the last tab on its card.
- Dogs that share a kennel are remembered. Picking one of them later adds the others.
- **Not this time** leaves a sibling out of one visit. **Remove permanently** breaks the link; the dog stays on file.
- A new dog in the family: check it in with **+ Add sibling** and it is linked from then on.

### Leaving today

- A kennel has a **green border** when its dog's check-out date is today or has passed.
- Its card has one **Exit checklist** tab. In a shared kennel it covers every dog leaving from it: one tick counts for each, and they are checked out together.
- On the Today page, click a number to list those dogs. Hovering a kennel link shows the same card; clicking it goes to the kennel with the card open. Ticking the last step checks the dog out and empties the kennel.
- Owner early, or no check-out date? Press **Leaving today** on the card.
- An admin adds, renames, reorders and deletes steps on the **Admin** page. With no steps, the card has **Mark picked up** instead.
- The **Today** page lists who is here, who is leaving and who went home.

## 4. Draft, save and approval

```mermaid
flowchart TD
  E[Edit] -->|about 1 second later| Dr[Private draft]
  Dr --> Sv{Save}
  Sv -->|admin| L[Live layout, version + 1]
  Sv -->|anyone else| Rq[Request: pending]
  Rq -->|admin approves| L
  Rq -->|admin sends back with a note| Ed[Sender fixes and resends]
  Rq -->|sender withdraws| X[Withdrawn]
```

- **Draft:** one per person per facility, stored in the database, so it follows you between devices.
- **Version check:** if someone else saved while you were editing, you are asked before replacing theirs. Nothing is overwritten silently.
- **Requests** cannot be edited after sending, so an admin approves exactly what they saw. One pending request per person per facility.
- There is no task list yet: an admin sees waiting requests as a banner on that facility.

### Who is in a kennel: the dog card

On the saved layout (not while editing), hover a kennel, tap it, or Tab to it. An empty one says **Empty**. A full one shows the dog as a
driver's license: photo on the left, details on the right. A full kennel also shows the dog's name, or a white dot when it is small.

| On the card | Comes from |
|---|---|
| Name, born, photo, medicine flag | `dogs` |
| VIP (switch on the card and check-in form; the kennel says VIP) | `dogs.vip` |
| Feeding code (hover it for the meaning) | `dogs.feeding_id` to `feeding`: 1 SID, 2 BID, 3 TID, 4 FF |
| Check-in and check-out | `stays`, the planned dates. "late" shows once the check-out date has passed |
| Arrived and picked up | `stays`, the actual times. A dog is in the kennel from arrival until pickup |

The view `kennel_dogs` joins these. Test dogs: `supabase/test_dogs.sql` (how to remove them is at the top of that file).

**VIP:** turn on the switch on the check-in form or the dog's card. The kennel says VIP (a gold diamond on a phone).

![A VIP kennel and its card](images/vip-card.png)
![VIP on the check-in form](images/vip-form.png)
![VIP on a phone](images/vip-phone.png)

### Check in and pickup

**Check in:** on the saved layout, click an empty kennel. A blank card opens, laid out like the dog card. Type the pet's name; a dog already on file is offered underneath, and picking it
fills in last name, birthday, feeding and medicine. Set check-in (now, unless changed), check-out date and time, and what was brought
(commas or new lines, with spell check). Press **Check in**.

**Pickup:** tick the **Exit checklist** on the card. The last tick records the time and empties the kennel. If the checklist has no steps, the
card shows **Mark picked up** instead.
The visit stays on file.

Admins can do both anywhere, staff at their own facilities, purchasers cannot. Both go through `check_in()` and `check_out()` (008).

### How to use

Every page has a **How to use** button that explains that page on the real screen; the layout editor and the review screen have their own.
The steps are the `TOURS` lists at the top of `tour.js`, one per page. Nothing can be saved while it runs. **Full tutorial**, on the Facilities page, runs all of them in order.

### Delete a whole layout

**Delete layout** (admin) asks for your password. It is refused while a dog is in one of the kennels, and it cannot be undone. Removing
a single kennel with a dog in it is refused too.

## 5. Who can do what

| | admin | purchaser | site_staff |
|---|---|---|---|
| Facilities seen | all | all | assigned only |
| Add a facility | yes | no | no |
| Draw a layout | yes | yes | yes, assigned only |
| Save makes it live | yes | no, sends a request | no, sends a request |
| Approve or send back | yes | no | no |
| See someone else's draft | no | no | no |
| Dogs and visits | full | read | read, assigned only |
| Delete a whole layout | yes, with password | no | no |

## 6. How a layout is stored (for changing the code)

- **Units:** feet. `x`, `y` is the top-left corner; `w`, `h` the size. The screen multiplies by the zoom.
- **Doors:** `side` is the wall (top, right, bottom, left); `end` is where along it (start = left/top, end = right/bottom).
- **Editing:** every edit goes through `change()`, which records undo and saves the draft. `paint()` updates only what changed.

| Table | One row per | Added by |
|---|---|---|
| `profiles` | person (role, name, username) | 001 |
| `sites` | facility (the UI says "facility"); `address` added by 005 | 001 |
| `site_assignments` | person + facility | 001 |
| `dogs`, `stays` | dog; visit. View `dog_stay_summary` | 003, 004 |
| `facility_layouts` | facility with a live layout: floor size, version | 006 |
| `layout_items` | thing on the live floor | 006 |
| `layout_requests` | proposed layout and its outcome | 006 |
| `layout_drafts` | unfinished work, private | 006 |
| `feeding` | feeding code: number, code, description | 007 |

006 also adds `save_layout()`, `review_layout()` and the view `facility_kennel_counts`. The page changes live layouts only through
those two functions. They run with the caller's own rights, so RLS still applies. Each item keeps its `item_id` across saves, so dogs
can later be linked to a kennel without losing the link when it moves.

| To change | Edit |
|---|---|
| A type's starting size or name | `LK.KINDS` in `layout.js` |
| Add a type | `LK.KINDS`, an icon in `IC` (`facilities.js`), a `.k-name` style (`facilities.css`), and a migration widening the `kind` check |
| Numbering, snapping, filling, flipping | `layout.js` (covered by `cd tests && npm test`) |
| Drag, buttons, screens | `facilities.js` |
| Who can do what | a new migration with RLS changes, never only the page |

## 7. Not built yet

- A photo can only be added at check-in, not to a dog already in a kennel.
- A replaced photo stays in storage until an admin deletes it in Supabase.
- One dog per kennel. No booking ahead, and no screen to edit a visit after check-in.
- No task list: an admin sees a waiting layout as a banner on that facility.
- A facility cannot be edited or turned off from the app.
- Database rules and the editor were checked on Dec 27 2026 with a temporary local database and a scripted browser. Those scripts are
  not in the repo. On the live project only an admin save has been tried (and rolled back); other roles have not been tested there.

## Appendix: the rest of the app

Plain HTML, CSS and JavaScript on GitHub Pages; Supabase holds the data and row-level security decides who may do what. No build step.

| File | What it does |
|---|---|
| `index.html`, `facility.html` | Empty shells. Both load the same scripts, so moving between them needs no page load |
| `facilities.js` | Home boxes, layout view, editor, drafts, review and save |
| `layout.js` | The editor's maths: numbering, snapping, filling rows, flipping, turning, comparing. No page or database code |
| `facilities.css` | Look of the home page and editor |
| `app.js` | Shared by every page: sign-in, top bar, messages, confirm popups, plain-English errors, idle sign-out |
| `style.css` | Older shared look, used by People and Account |
| `people.html` | Admin: staff, roles, which facilities they can open |
| `account.html` | The signed-in person's account |
| `config.js` | Project URL, publishable key, username domain, idle minutes |
| `supabase/migrations/` | Database changes, numbered, run in order |
| `tests/qa.js` | Checks: `cd tests && npm test` |

**Also broken outside the kennel part:**
- The People page cannot create accounts, reset passwords or turn logins off: its server function, `manage-users`, is not deployed.
- `record_login` and the business timezone functions do not exist here, so last-login dates are not recorded.
- `dogs`, `stays` and `dog_stay_summary` still allow `TRUNCATE` for signed-in users. Needs a small migration.

## Screenshots

Made with test data (Dec 27 2026), not the live site.

### Home: the facility boxes

![Home: the facility boxes](images/home-facilities.png)

### The + Add menu

![The + Add menu](images/add-menu.png)

### Dragging a + to make more kennels

![Dragging a + to make more kennels](images/pull-a-row.png)

### Hover toolbar: flip, turn, duplicate, delete

![Hover toolbar: flip, turn, duplicate, delete](images/hover-toolbar.png)

### Editing one kennel

![Editing one kennel](images/edit-kennel.png)

### A saved draft waiting for you

![A saved draft waiting for you](images/saved-draft.png)

### The saved layout

![The saved layout](images/saved-layout.png)

### Phone: saved layout

![Phone: saved layout](images/phone-view.png)

### Phone: editing

![Phone: editing](images/phone-edit.png)

### Admin reviewing a layout sent by staff

![Admin reviewing a layout sent by staff](images/admin-review.png)

### Small phone

![Small phone](images/phone-small.png)

### Stretching a hallway to the end of a row

![Stretching a hallway](images/stretch-hallway.png)

### Phone: a yard with its stretch bars

![Phone stretch bars](images/phone-stretch.png)

### The dog card

![Dog card](images/dog-card.png)

### The dog card on a phone

![Dog card on a phone](images/dog-card-phone.png)

### Deleting a layout

![Delete layout asks for a password](images/delete-layout.png)

### Checking a dog in

![Check-in form](images/check-in.png)

### Marking a dog picked up

![Pickup confirmation](images/pickup.png)

### How to use

![Walkthrough](images/how-to-use.png)
