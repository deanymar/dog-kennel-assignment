/*
 * FILE: config.js - the ONLY file you edit to point the site at a different Supabase project.
 * Loaded before app.js on every page. [Dec 2026, copied from the order tracker's config.js]
 *
 * SUPABASE_URL  = Project URL for Dog Kennel Assignment.
 * SUPABASE_KEY  = the PUBLISHABLE key (starts sb_publishable_). Safe in a public repo ONLY because
 *                 Row Level Security is on for every table.
 *
 * NEVER put the SECRET key (sb_secret_...) or a Slack/Anthropic token here or in any file in this repo.
 * Those belong in Supabase Edge Function secrets only.
 */
window.CONFIG = {
  SUPABASE_URL: "https://mdrmtmlysnpugejpkyzc.supabase.co",
  SUPABASE_KEY: "sb_publishable_yfJPQBqo8sIVNtGbnglkqg_zNCH9Is9",
  /* AUTH_DOMAIN: people sign in with a USERNAME; Supabase only takes email logins, so the app turns "maria" into
   * maria@<this domain>. ".invalid" is a reserved name that can never be a real site (RFC 2606). Never use gmail.com or similar.
   * Carried over from the order tracker; check that Supabase accepts it on the first account created in People. */
  AUTH_DOMAIN: "staff.dogstop.invalid",
  /* IDLE_MINUTES: automatic sign-out after this many minutes with no activity. Set 0 to turn it off. */
  IDLE_MINUTES: 60
};
