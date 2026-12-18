# LeetCode verification, admin skips, and interface update

## Authorized scope and pending source

The user approved accepted-submission verification: players submit on LeetCode, then this app verifies a recent accepted result. They additionally requested admin round skipping, larger fonts, less screen text without losing instructions, a Rules page, pre-game problem uploads in settings, a dashboard leaderboard link, and clickable Live scores/profile links. They explicitly specified that LeetCode usernames must be collected at signup. For round skipping, they clarified: end the section and start the break, with a separate option to skip the break.

The user supplied `C:\Users\Kyle\Downloads\Hackathon Rules.pdf` as a rules source and authorized it to override earlier rules if inconsistent. That Windows path is not accessible in this Linux workspace and no PDF was attached/found in the project. The assistant asked the user to attach the PDF. Until its contents are available, the Rules page describes the existing agreed rules; do not claim it reproduces or has been reconciled with the PDF.

## Database and trusted verification

Apply migration 004 after 003, then 005. The migrations create no accounts or game data. Migration 004 adds LeetCode handles to profiles, requires a handle for new signup metadata, and leaves existing accounts able to add one from their dashboard. Handles are case-insensitively unique. Metadata cannot set `leetcode_verified` or admin status. An admin confirms account ownership in person using the Players tab; updating one's handle clears that confirmation.

`prepare_problem_verification` is an authenticated RPC that checks the caller's membership, confirmed handle, active difficulty, and drink checkpoints, then enforces one upstream lookup per user per 15 seconds. It returns the canonical problem slug and server-defined window. Previously verified problems return idempotently without another lookup. Clients cannot choose the lookup username/window or award points.

`POST /api/leetcode/verify` authenticates the session with `getUser`, fetches only the fixed alfa-leetcode-api accepted-submission endpoint (15-second timeout, no redirect following, uncached), validates the response shape, and matches the exact slug and submission timestamp. A missing record or provider failure is not a wrong-answer verdict. The feed is limited to recent results; manual admin grading remains available. No LeetCode cookies or passwords are collected.

The server needs **SUPABASE_SECRET_KEY** (modern secret key) or **SUPABASE_SERVICE_ROLE_KEY** (legacy service-role key), configured only on the server/Render. Never use a NEXT_PUBLIC_ prefix or put it in browser code. The assistant must not read `.env` files; the host enters this value directly. Without it, automatic verification returns an unavailable message and manual grading still works. This setting is needed because granting point-awarding RPC access to browser roles would let clients forge results.

Only `service_role` can execute `award_leetcode_solve`. It rechecks membership, confirmed identity, exact problem slug, active deadline and drink lock, locks the membership row, inserts unique solve evidence, and increments the existing counter once in the same transaction. Evidence retains LeetCode handle, slug, submission ID and timestamp. Uniqueness is per player/game/problem and per game/submission ID. Duplicate verification does not undo or re-add manual admin corrections. A problem or account changed during lookup cannot receive stale evidence. Submitted timestamps must be within the running section, after joining, and not in the future; verification must complete while the section is still active. Late/manual approvals remain an admin responsibility.

`problem_solves` reads are restricted to the player or admins; all client writes are revoked. Private request-rate records are not exposed. No remote migrations, live account changes, or actual user-history lookups were performed during implementation.

## Admin round controls

Migration 005 adds early `ended_at` and `break_skipped_at` timestamps without rewriting section starts. Shared SQL helpers define the effective end/break deadlines for the state RPC, problem RLS, checkpoint calculation, verification, and admin starts. **Skip round** ends the running section now, starts its configured break, and replaces future checkpoints with a single immediate section-end checkpoint. Already elapsed/paid intervals remain intact. The final section ends without a break.

**Skip break & start next round** is an explicit admin action that starts the next difficulty immediately. Natural break expiry still waits for the admin's normal Start button. Skip RPCs require the expected section position and a game row lock; stale/double clicks cannot accidentally skip the next round. Non-admins cannot invoke them.

## Verification completed so far

Local SQL/logic tests, lint, TypeScript, and production compilation pass. SQL tests prove signup metadata restrictions, confirmed-handle requirements, authenticated-client forgery rejection, rate limiting, service-only/idempotent awards, preserved admin adjustments, and round/break skip behavior. Parser tests reject malformed/contradictory provider payloads and out-of-window/wrong-problem results. Further interface checks and final documentation updates are in progress.

Upstream schema/reference: https://github.com/alfaarghya/alfa-leetcode-api/blob/main/swagger.yaml. This is an unofficial result feed, not an official LeetCode judging API.
