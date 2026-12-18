# Drunk Hackathon context

The user requested a Next.js drinking/coding game with Aceternity visuals, Supabase, credential signup/login, self-selected usernames, multiple simultaneous games, game-specific drinks and coding leaderboards, a personal drink-increment page, and an admin player list with increment/decrement for both counters. Admins are granted manually by changing the database boolean `is_admin`; there is no UI to grant admin access.

All implementation context belongs in this directory. See `architecture.md`, `setup.md`, `timers-and-problems.md`, and `schema-review.md`. Keep these documents current when changing behavior. Never store credentials here.

Current launch policy is in `private-launch.md`: automatically confirm new email/password signups, keep signup open (no allowlist), and privately share the Render URL with friends. Resend/domain setup is deferred. These choices supersede earlier email-verification setup advice.

`verification-implementation.md` covers the approved LeetCode accepted-result integration, required signup handles, admin skips, Rules/scoreboard navigation, and pending rules PDF. Apply migrations 004/005 after 003 and configure the server-only verification key. The Windows PDF path is inaccessible here; its content has not been incorporated.

Deferred issues are tracked in `known-issues.md`, including an unconfirmed Brave crash while entering a space in a signup username and a separate Grammarly hydration warning. The user requested revisiting these later.

## Standing workflow preferences

- Do not read, open, print, or search `.env` files or their local variants. Do not dump environment variables or configuration values. Next.js may load its configuration normally when running the app or build; never expose the values.
- Never commit real environment files. The placeholder `.env.example` template may be tracked; no reading of environment files is needed to stage known template paths.
- Commit work regularly in focused, logical sections using relevant messages and explicit repository-relative paths. Check staged filenames before each commit. Do not push unless requested.

Defaults pending user feedback: email/password login with a unique public username; signed-in players may join active games; global admins create/close games and adjust counters; public read-only leaderboards. Start with a dark arcade visual direction, replaceable when the user supplies visuals.
