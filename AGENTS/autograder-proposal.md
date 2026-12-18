# Autograder feasibility — proposal only

**Status update:** the user approved the accepted-submission verification approach below. It is now implemented; see `verification-implementation.md`. Earlier Judge0/in-app execution ideas remain unselected, and LeetCode still performs all judging.

The user asked whether an autograder could be incorporated into the app. This is exploratory; no runner/provider, supported languages, grading policy, or implementation has been selected. No new application code, migrations, accounts, API keys, or infrastructure were created.

## Suggested approach

Use a hosted sandboxed execution service such as Judge0. A player submits code in the problem room; an authenticated Next.js server endpoint verifies membership, active section, and drink lock; the execution service runs the code against private tests; trusted server-side logic records the result and awards credit. Do not execute untrusted player code directly in the Next.js/Render application process or accept client-reported verdicts.

Judge0 supports source code, language selection, stdin, expected output comparison, asynchronous submission results, and time/memory limits. References checked: https://judge0.com/ and https://ce.judge0.com/.

The app currently stores LeetCode titles/URLs and manually graded totals. A link alone does not provide the private test data and language-specific harness needed for in-app grading. The main preparation work for the proposed 75 problems is defining input/output cases, expected results, and wrappers for LeetCode-style function/class signatures. An execution service supplies code execution, not those problem definitions.

## Integration scope if approved

- In-app code submission UI with initially one language to limit harness work before the user's next-day launch.
- Private test definitions accessible to the server, never public problem reads or arbitrary browser queries. Hidden-test details must not leak through returned runner output/verdict payloads.
- Submission records and asynchronous result polling, with server-side time/memory limits, network restrictions as supported, and bounded submission rates.
- A unique first-solve credit per `(game_id, user_id, problem_id)` awarded transactionally/idempotently. Repeated accepted submissions or retried callbacks must not increment the leaderboard repeatedly. Retain existing manual admin corrections/override.
- Explicit deadline policy for submissions still running when a section ends; decide before implementing.
- Provider credentials configured securely on the server/Render. Never expose them in browser code or read the user's environment files.

For a next-day launch, retain manual grading as a fallback. Automated grading for all LeetCode-style problems is additional work; do not promise that selecting a runner automatically grades existing links or reproduces LeetCode's private tests.

## Decisions needed

First clarify whether players should submit code inside this app or keep submitting on LeetCode and import/verify its verdicts. Those are different integrations. For in-app grading, choose the language(s), runner service/access, and test/harness format, then implement a narrow initial slice before expanding.

## Follow-up: reuse LeetCode's own judge

The user asked whether LeetCode or a third party exposes an API that runs LeetCode tests and returns a boolean. Research did not identify a documented, supported public service for third-party apps to submit arbitrary code to LeetCode's judge. Unofficial submission integrations exist (for example https://github.com/kawre/leetcode.nvim), but use LeetCode login/session cookies and internal interfaces, and document expired-session/API-restriction failures. Do not present this as an officially supported integration or ask users to paste account cookies into chat.

The lower-effort proposal for this app is **accepted-submission verification**:

1. Associate each player with a LeetCode username, with the host confirming that mapping for the friend group.
2. Players solve and submit on LeetCode itself, which performs the judging.
3. A Verify button triggers a server-side lookup of that player's visible recent accepted submissions.
4. Match the exact problem slug and submission time within the correct game section, check membership/access rules and award credit only once per player/game/problem.
5. Preserve manual admin grading when the service cannot verify a solve.

An available third-party example is https://github.com/alfaarghya/alfa-leetcode-api. Its README documents `/:username/acSubmission` for the last 20 accepted submissions. This is an unofficial statistics/recent-results wrapper, not a judge or a service that submits new code. Recent-history limits, visibility, provider failures, and throttling make it unsuitable as an infallible pass/fail oracle. An unavailable API or a missing item in a limited feed must mean **not verified / unavailable**, not a failed solution. Use bounded on-demand checks and persist successful evidence rather than repeatedly fetching every problem. No live user histories were queried during research.

If the user is willing to change problem platforms, Codeforces has documented submission-history APIs: https://codeforces.com/apiHelp/methods#user.status and https://codeforces.com/apiHelp/objects#Submission. A settled accepted submission uses verdict `OK`; matching timestamps and problem identity remain necessary. This would require revising the current LeetCode-only URL constraints and problem selection, so it is an alternative only, not an implemented change. Its history API does not itself provide arbitrary code execution through our app.

No LeetCode result integration, schema migration, platform change, or account linking has been implemented or selected yet.
