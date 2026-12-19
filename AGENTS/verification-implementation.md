# LeetCode verification, admin skips, and interface update

## Authorized scope and pending source

The user approved accepted-submission verification: players submit on LeetCode, then this app verifies a recent accepted result. They additionally requested admin round skipping, larger fonts, less screen text without losing instructions, a Rules page, pre-game problem uploads in settings, a dashboard leaderboard link, and clickable Live scores/profile links. They explicitly specified that LeetCode usernames must be collected at signup. For round skipping, they clarified: end the section and start the break, with a separate option to skip the break.

The user supplied `C:\Users\Kyle\Downloads\Hackathon Rules.pdf` as a rules source and authorized it to override earlier rules if inconsistent. That Windows path is not accessible in this Linux workspace and no PDF was attached/found in the project. The assistant asked the user to attach the PDF. Until its contents are available, the Rules page describes the existing agreed rules; do not claim it reproduces or has been reconciled with the PDF.

## Database and trusted verification

Apply migration 004 after 003, then 005. The migrations create no accounts or game data. Migration 004 adds LeetCode handles to profiles, requires a handle for new signup metadata, and leaves existing accounts able to add one from their dashboard. Handles are case-insensitively unique. Metadata cannot set `leetcode_verified` or admin status. An admin confirms account ownership in person using the Players tab; updating one's handle clears that confirmation.

`prepare_problem_verification` is an authenticated RPC that checks the caller's membership, confirmed handle, active difficulty, and drink checkpoints, then enforces one upstream lookup per user per 15 seconds. It returns the canonical problem slug and server-defined window. Previously verified problems return idempotently without another lookup. Clients cannot choose the lookup username/window or award points.

`POST /api/leetcode/verify` authenticates the session with `getUser` and requests the latest 20 accepted results from LeetCode's public GraphQL endpoint. On a request failure or invalid response, it tries the fixed alfa-leetcode-api endpoint once. The direct lookup has five seconds, and the two attempts share a 15-second deadline. Both requests are uncached and reject redirects. The server validates each feed and matches the exact slug and submission timestamp. A valid feed without a matching record returns `not_verified`. Both feeds use recent history and require no LeetCode credentials.

The server needs **SUPABASE_SECRET_KEY** (modern secret key) or **SUPABASE_SERVICE_ROLE_KEY** (legacy service-role key), configured in local `.env.local` or in the deployed server environment. The host enters the value directly. The assistant must not read `.env` files. The POST response includes a code when it returns HTTP 503:

- `scoring_not_configured` means the server scoring configuration is missing or the award RPC rejected its credentials or permissions. Check the server log, Supabase project key, and applied migrations, then restart or redeploy after changing the configuration.
- `provider_unavailable` means the accepted-submission lookups failed. Retry after the 15-second verification cooldown or use manual credit.
- `scoring_unavailable` means Supabase returned an unexpected award error. Check the server log and retry or use manual credit.

Server logs report the failed stage or provider and a sanitized reason. The scoring key is required because granting point-awarding RPC access to browser roles would let clients forge results.

Only `service_role` can execute `award_leetcode_solve`. It rechecks membership, confirmed identity, exact problem slug, active deadline and drink lock, locks the membership row, inserts unique solve evidence, and increments the existing counter once in the same transaction. Evidence retains LeetCode handle, slug, submission ID and timestamp. Uniqueness is per player/game/problem and per game/submission ID. Duplicate verification does not undo or re-add manual admin corrections. A problem or account changed during lookup cannot receive stale evidence. Submitted timestamps must be within the running section, after joining, and not in the future; verification must complete while the section is still active. Late/manual approvals remain an admin responsibility.

`problem_solves` reads are restricted to the player or admins; all client writes are revoked. Private request-rate records are not exposed. No remote migrations, live account changes, or actual user-history lookups were performed during implementation.

Admin fallback is per-problem, not just a blind counter increase: expand a problem in Game settings, choose a player under Manual credit, and press Award solved credit. The guarded `award_manual_solve` RPC records `source = admin` evidence without inventing a LeetCode submission/timestamp and increments once. Manual and automatic credit share the same unique solve key, preventing later automatic verification from double-counting a manually approved solution. The Players +/- controls remain explicit total corrections.

## Admin round controls

Migration 005 adds early `ended_at` and `break_skipped_at` timestamps without rewriting section starts. Shared SQL helpers define the effective end/break deadlines for the state RPC, problem RLS, checkpoint calculation, verification, and admin starts. **Skip round** ends the running section now, starts its configured break, and replaces future checkpoints with a single immediate section-end checkpoint. Already elapsed/paid intervals remain intact. The final section ends without a break.

**Skip break & start next round** is an explicit admin action that starts the next difficulty immediately. Natural break expiry still waits for the admin's normal Start button. Skip RPCs require the expected section position and a game row lock; stale/double clicks cannot accidentally skip the next round. Non-admins cannot invoke them.

## Verification completed so far

Local SQL/logic tests, lint, TypeScript, and production compilation pass. SQL tests prove signup metadata restrictions, confirmed-handle requirements, authenticated-client forgery rejection, rate limiting, service-only/idempotent awards, preserved admin adjustments, and round/break skip behavior. Parser tests reject malformed/contradictory provider payloads and out-of-window/wrong-problem results. All twelve mocked desktop/mobile interface checks also pass; production compilation was repeated successfully after the final manual-credit changes. Live Supabase/provider integration still requires the host to apply the migrations and configure the server key.

## Interface and navigation

Signup now requires both the existing display username and a separate LeetCode handle. Existing users can add/change the latter in My dashboard. Admin > Players shows profile links and Confirm handle buttons. The problem room displays Verify solution/Verified status and a clear admin fallback on missing results or provider outages; it does not label missing history as a failed submission.

Home retains the timer, stats, and both leaderboards, with a shorter heading and fewer marketing/tagline elements. Shared body/form/control type is larger, and longer instructions are retained on `/rules`. The Rules page has dynamic section durations plus signup, submission, scoring, drink/checkpoint, and admin-control instructions. It remains based on prior conversation, pending the inaccessible PDF.

`/scoreboard?game=<uuid>` provides focused standings. The top Live scores link and the dashboard's Game leaderboard link navigate there; the top profile link navigates to `/me` for the selected game. Sidebar and footer expose Rules. Admin tabs separate Game settings, Players, and Create game. Newly created games are automatically selected. Game settings exposes problem imports before start, including `.txt`/`.tsv` file uploads (up to 1 MB) with one URL or `Title | URL`/tab-separated row per line. There is no 25-problem cap. Existing problem editors are collapsible to reduce visual clutter.

## Browser validation

`npm run test:game-ui` uses `playwright.game.config.ts` against a configured development app. It mocks browser Auth/DB/verification requests and creates no live records. Twelve checks pass across desktop and mobile: required LeetCode signup handle, profile/scoreboard links and game selection, successful once-only verification UI, outage/manual fallback, file imports before start, admin confirmation of handles, explicit round/break skips, and readable rules without horizontal overflow. These are controlled UI checks, not proof of real upstream availability or the host's server-key configuration. `npm run test:browser` remains the separate read-only preview suite for development with public configuration unset.

Fallback provider reference: https://github.com/alfaarghya/alfa-leetcode-api/blob/main/swagger.yaml. Both lookups depend on LeetCode's public recent-submission data.
