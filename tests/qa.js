/*
 * WHAT: a small test runner with no dependencies. Run it with `cd tests && npm test`.
 * WHY: CONTRIBUTING.md asks for a QA step before every merge. Starts with two safety checks:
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

console.log(`${passed} / ${passed + failed} passed`);
process.exit(failed === 0 ? 0 : 1);
