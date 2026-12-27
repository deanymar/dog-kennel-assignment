/*
 * WHAT: a small test runner with no dependencies. Run it with `cd tests && npm test`.
 * WHY: CONTRIBUTING.md asks for a QA step before every merge. Two safety checks and the layout editor's maths:
 *      config.js holds only the publishable key, and no secret key is committed anywhere in the repo.
 * SOURCE: CONTRIBUTING.md section 5 (Verify) and CLAUDE.md "Hard rules". [Dec 27 2026]
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
let passed = 0;
let failed = 0;

function ok(description, condition) {
  if (condition) {
    passed++;
  } else {
    failed++;
    console.log("FAIL: " + description);
  }
}

// Read every text file in the repo, skipping git and dependency folders.
function listFiles(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === ".git" || name === "node_modules") continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) listFiles(full, out);
    else out.push(full);
  }
  return out;
}

const configPath = path.join(ROOT, "config.js");
const config = fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf8") : "";

ok("config.js exists", config.length > 0);
ok("config.js has an https SUPABASE_URL", /SUPABASE_URL:\s*"https:\/\/[^"]+\.supabase\.co"/.test(config));
ok("config.js uses a publishable key (sb_publishable_)", /SUPABASE_KEY:\s*"sb_publishable_[^"]+"/.test(config));

// A real secret key is the prefix plus a long random tail. Docs that merely mention the prefix are fine.
const SECRET_KEY = /sb_secret_[A-Za-z0-9_-]{16,}/;
const secretHits = listFiles(ROOT).filter((file) => {
  try {
    return SECRET_KEY.test(fs.readFileSync(file, "utf8"));
  } catch {
    return false; // skip binary files
  }
});
const realHits = secretHits;
ok("no secret key (sb_secret_) anywhere in the repo", realHits.length === 0);

// Every page has its own How to use (K25). [Dec 27 2026]
const tour = fs.readFileSync(path.join(ROOT, "tour.js"), "utf8");
for (const page of fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"))) {
  const html = fs.readFileSync(path.join(ROOT, page), "utf8");
  const key = (html.match(/<body[^>]*data-page="(\w+)"/) || [0, "home"])[1];
  ok(page + " loads tour.js and has its own steps", html.includes('src="tour.js"') && tour.includes(`  ${key}:{name:`));
}

// Layout editor maths (layout.js). [Dec 27 2026]
const LK = require("../layout.js");
const K = (id, label, x = 0, y = 0, more = {}) => ({ id, kind: "regular", label, x, y, w: 4, h: 6, side: "bottom", end: "start", ...more });
const FLOOR = { w: 80, h: 50 };
let idn = 0;
const nid = () => "n" + ++idn;
ok("numbers count on: 9 to 10, A9 to A10, 007 to 008", LK.nextLabel("9", new Set()) === "10" && LK.nextLabel("A9", new Set()) === "A10" && LK.nextLabel("007", new Set()) === "008");
ok("a number already in use is skipped", LK.nextLabel("1", new Set(["2", "3"])) === "4");
ok("repeated numbers are caught, ignoring capitals", LK.badLabels([K("a", "A1"), K("b", "a1"), K("c", "2")]).length === 2);
const row = LK.fill([K("a", "1")], "right", 3, [K("a", "1")], FLOOR, nid);
ok("dragging out 3 makes 3 more, edge to edge, numbered on", row.map((i) => i.x + ":" + i.label).join() === "4:2,8:3,12:4");
ok("filling stops at the wall", LK.fill([K("a", "1", 72)], "right", 5, [K("a", "1", 72)], FLOOR, nid).length === 1);
ok("filling skips a taken spot", LK.fill([K("a", "1")], "right", 2, [K("a", "1"), K("b", "9", 4)], FLOOR, nid).length === 1);
ok("flipping twice puts the door back", ["x", "y"].every((a) => LK.same(LK.flip(LK.flip(K("a", "1"), a), a), K("a", "1"))));
ok("four turns put a kennel back", LK.same([1, 2, 3, 4].reduce((i) => LK.turn(i, FLOOR), K("a", "1", 20, 20)), K("a", "1", 20, 20)));
const mid = LK.mid(K("a", "1", 0, 0));
ok("four turns in a corner put a kennel back too", LK.same([1, 2, 3, 4].reduce((i) => LK.turn(i, FLOOR, mid), K("a", "1", 0, 0)), K("a", "1", 0, 0)));
ok("a stretched edge snaps to a neighbour, else a whole foot, else stays free", LK.snapEdge(10.4, [10.5], 0.5, true).v === 10.5 && LK.snapEdge(10.4, [20], 0.5, true).v === 10 && LK.snapEdge(10.4, [], 0.5, false).v === 10.4);
const d = LK.diff([K("a", "1"), K("b", "2")], [K("a", "1", 5), K("c", "3")]);
ok("compare finds added, changed and removed", d.added.length === 1 && d.changed.length === 1 && d.removed.length === 1);

console.log(`${passed} / ${passed + failed} passed`);
process.exit(failed === 0 ? 0 : 1);
