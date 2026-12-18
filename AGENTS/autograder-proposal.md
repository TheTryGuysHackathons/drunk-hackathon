# Autograder feasibility — proposal only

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
