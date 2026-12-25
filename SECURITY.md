<!--
  WHAT: How to report a security problem in the Dog Kennel Assignment app.
  WHY: GitHub shows this file under the repo's Security tab; people need one private route to Dean.
  SOURCE: docs/GITHUB_SECURITY.md; supabase/SECURITY_REVIEW.md. Added Dec 25 2026.
-->
# Security policy

This is a private app for The Dog Stop. It is not open for public use.

## Reporting a problem

Do not open a public issue for a security problem. Tell Dean directly, in person or by a private message.

Include:
- what you saw and which page or action
- the account you were signed in as (username only, never a password)
- the date and time

## Secrets

- Never put a secret key, password, or token in this repo, in an issue, or in a pull request.
- The only key in the repo is the publishable key in `config.js`. It is safe only because Row Level Security is on for every table.
- If a secret is ever pushed by mistake: rotate it in Supabase first, then remove it from git history. Deleting the file alone is not enough.

## Supported versions

Only `main` is supported.
