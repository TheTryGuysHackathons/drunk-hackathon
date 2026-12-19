# Three-section game flow and problem sets

## User requirements and accepted choices

The follow-up requested a large home-page timer above the leaderboards, three independent configurable sections, interval drink reminders and problem lockouts, timed breaks with admin-controlled resumption, and admin-managed/bulk-importable LeetCode sets. The user confirmed medium defaults to two hours; a coincident interval/section-end checkpoint requires one drink, not two; and every added problem is visible for the active difficulty, with 25 an initial target rather than a maximum.

| Section | Default duration | Default drink interval | Scheduled drinks |
| --- | --- | --- | --- |
| Easy | 120 minutes | 30 minutes | 4 |
| Medium | 120 minutes | 60 minutes | 2 |
| Hard | 60 minutes | 60 minutes | 1 |

Breaks default to 15 minutes. Admins configure all six duration/interval values and the shared break length at game creation, or save edits before the first section starts. Section/interval lengths accept integer minutes from 1 to 1,440; breaks accept 0–120 minutes. No timer edits are allowed after any section starts.

## State and authority

Apply migrations 001–006 in filename order to a new Supabase project. Migrations 004/005 extend this flow with verified LeetCode solves and admin skip controls; see `verification-implementation.md`. The second migration also backfills three waiting sections for any games already present. It adds `game_sections`, `drink_checkins`, and `game_problems`, plus game creator/break metadata. The creator is captured from the authenticated admin, never trusted from a client-supplied user ID. Existing global admins can manage all games.

`get_game_state(game_id)` returns the database timestamp, effective phase, section timestamps/configuration, and only the caller's checkpoint state. Anonymous callers get public timing information without any player's obligations. Timer phases are derived from persisted timestamps, so no cron job or connected host browser is needed to advance elapsed time.

1. A newly created game waits for an admin to press **Start easy**.
2. A running section remains active until its configured deadline, regardless of browser refreshes.
3. At its deadline the old problem set locks and the break countdown starts automatically at that exact timestamp. The final section instead becomes finished.
4. At break expiry the game enters `awaiting_start`; it does not advance automatically. An admin must press **Start medium** or **Start hard**. The RPC rejects attempts before both the section and break have elapsed, and serializes transitions with a game row lock.
5. The hard section ends the game flow. Players can still log the last required drink while the game remains open. Manually closing a game blocks logging and joining; reopening preserves elapsed timestamps rather than pausing/restarting timers.

The browser polls state every three seconds and renders the countdown between polls using its offset from server time. Focus/visibility changes trigger a fresh synchronization. Clients independently hide problem links as local deadlines pass; SQL RLS remains authoritative regardless of browser clocks or cached UI. Snapshot data is scoped to both game and current profile so user switches cannot reuse someone else's checkpoint state.

The problem room keeps the current list visible during its ten-second background refresh and shows loading only while fetching a new game, player, or difficulty's list. Verification feedback appears below the list so the tabs and rows keep their position.

## Drink checkpoints and remaining-drink visualization

Checkpoints occur at each interval strictly before the deadline, plus one at section end. A coincident interval/end is a single checkpoint. Non-divisible durations still receive a final checkpoint. Each section's count is `ceil(duration / interval)`.

Required checkpoints are computed from section starts and membership time. A late joiner is responsible for checkpoints after joining, not ones already elapsed. Unpaid checkpoints accumulate, including through breaks and into later sections. All overdue checkpoints must be cleared before problem access resumes.

### Punishment wheel

Admins manage the selected game's wheel under Game settings, using paste or a text file with one challenge per line. The bulk importer trims entries and skips duplicates, and admins can edit or remove entries while the game is active. Use optional, alcohol-free challenges. Existing games start with an empty wheel.

When a checkpoint is due, **Spin instead** opens the checkpoint wheel if there are entries or an unfinished draw. The database assigns the oldest overdue checkpoint one result, which survives refreshes and later wheel edits. The player presses **Completed** to clear that checkpoint without adding a drink. The Wheel tab can also spin the game wheel casually, with no scoring effect.

Migration 006 keeps the existing checkpoint ledger. The bound drink and wheel actions use the same membership lock and check the expected checkpoint before awarding credit. Stale actions cannot clear the next checkpoint. Apply migration 006 before deploying this feature.

`increment_drinks` atomically locks the caller's membership, clears at most the oldest already-due checkpoint, and increments the caller's total. Drinks logged early still increment the scoreboard but never prepay future checkpoints. There is no arbitrary-user argument or client-provided timestamp. `drink_checkins` has no direct client read/write grants. Admin +/- controls remain scoreboard corrections and deliberately do not change checkpoint completion; the UI explains this distinction.

The home timer and personal dashboard show **username: N checkpoints remaining**, a **due now** count, and checkpoint dots (green completed, amber due, outlined future). Remaining includes future required checkpoints in the current section, while due includes unpaid checkpoints across all sections. At most 40 individual dots are rendered for very long custom schedules, with a remaining-count label; all checkpoints are still enforced.

## Reminders

`GameNotifications` is mounted globally so participants receive reminders on every application page. It uses an accessible native dialog and optional desktop notifications requested only by an explicit user click. Events are deduplicated by game/user/section/checkpoint in localStorage, with an in-memory fallback. Dismissing a reminder never clears the lockout.

- Interval: `A checkpoint is due.`
- Easy/medium boundary: a due-checkpoint reminder and the next difficulty and break duration.
- Break expiry: `Game resumed!` followed by an explicit explanation that the admin must start the next section and problems remain locked meanwhile.
- Admin start: `Game resumed!` with the new active difficulty.
- Final boundary: an all-sections-complete message and a reminder about remaining checkpoints.

Foreground timing is driven by deadline comparisons, not decrementing counters. Background/suspended/closed browsers cannot guarantee delivery at the exact instant; reopening/resuming catches up using server timestamps and unpaid checkpoint records. Desktop notifications depend on browser permission/support, with the native dialog as the fallback. Reference: https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API/Using_the_Notifications_API.

## Problem visibility and administration

`/problems?game=<id>` exposes only the active difficulty's problem titles and URLs, to joined, signed-in players with no overdue checkpoints. Easy is hidden once medium begins, and medium is hidden once hard begins. Before start, during breaks, while awaiting an admin, and after completion, all problem links are hidden. Difficulty labels remain visible as locked indicators.

The same rules apply to direct `game_problems` SELECT calls through RLS and `can_access_problems`. Admins have read access to all difficulties in the admin editor even when players are locked out. Public anonymous users cannot read problem rows. Guarded admin RPCs handle writes; direct table writes are not granted.

Admin **Problem sets** supports bulk import by selected difficulty, then editing individual titles, URLs, and difficulties. There is no 25-row cap. Import lines accept `Title | https://leetcode.com/problems/slug/`, a tab separator, or a bare LeetCode problem URL with a title derived from its slug. Client parsing validates every nonblank line before importing, canonicalizes URLs, and reports line numbers for invalid data. Database checks independently validate difficulty, title, and LeetCode URL. Each import is atomic; existing canonical duplicate URLs anywhere in that game are skipped. Individual edits reject duplicate links. The application does not supply a fabricated initial list of 75 problems; the host imports the desired sets.

Player problem lists refresh every ten seconds while visible. The app controls its own pages and API responses; it cannot close or revoke external LeetCode tabs or links that players already opened. In-person enforcement covers those, as requested. Coding totals remain manually graded/updated by admins.

## Verification and orchestration

`tests/sections-database.test.ts` applies all three real SQL migrations to PGlite with stubbed Supabase identity and verifies complete easy/medium/hard transitions, defaults, settings locking, role permissions, imports over 25 items, duplicate handling, unsafe URL rejection, editing, direct-row visibility, early-drink behavior, missed checkpoints, late joining, independent games, breaks, and final-drink settlement. `tests/timer.test.ts` checks exact local deadlines, waiting for the admin, final completion, formatting, and bulk parser behavior. Existing security/leaderboard tests remain in place. Browser preview tests cover the large timer's position/defaults and locked problem room in both desktop and mobile viewports.

The orchestrate-subagents skill was considered/read, but its required named tier agents were unavailable in this runtime. No workers were spawned; implementation and verification were completed locally.
