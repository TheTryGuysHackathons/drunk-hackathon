# Known issues deferred by the user

## Unconfirmed Brave crash while entering a username — 2026-12-18

**Status: deferred, not reproducible; no confirmed root cause or fix.** The user explicitly requested recording this and revisiting it later after they also could not reproduce it. Do not continue crash investigation or apply speculative mitigations without a reason to reopen it.

### Reported symptoms

- On the signup form, the user typed a space in the username field in Brave.
- The browser froze for less than a second, then the whole browser closed.
- No application error screen appeared at the moment of the crash.
- Brave version, OS, extension versions, and crash report IDs were not collected.
- The user later retried and could not reproduce the crash.

### Verification already performed

A fresh headless Chromium browser visited the existing development server's `/login` page. All Supabase REST/auth requests were intercepted with local responses, so the reproduction attempt created no live account or database rows. Typing `player`, Space, then `name` produced `player name`. The input correctly became invalid (`patternMismatch: true`), the browser did not crash, and there were no page JavaScript errors. Submitting the form sent zero signup requests because native validation blocked the invalid username. This was Chromium, not Brave; no Brave executable was available in the environment.

Username rules remain 3–24 letters, numbers, or underscores, enforced by the existing form and database constraints. Spaces are invalid, but invalid input should never close a browser.

### Separate hydration warning supplied by the user

The user also supplied a React hydration warning at `src/app/layout.tsx`'s `<body>` showing unexpected attributes:

```text
data-new-gr-c-s-check-loaded
data-gr-ext-installed
```

These are associated with Grammarly modifying the DOM before React hydrates. The warning identifies an extension-induced attribute mismatch; it does **not** establish that Grammarly or this warning caused the whole-browser crash. No application timestamp mismatch was identified in this trace.

An upstream Brave report describes a similar nickname-field crash with an address-autofill workaround, but it concerns another site and is only a possible investigation lead: https://github.com/brave/brave-browser/issues/59759. React's guidance on limited hydration-warning suppression: https://react.dev/reference/react-dom/client/hydrateRoot. Attribute identification reference: https://www.codingdeft.com/posts/nextjs-warning-extra-attributes-server/.

### Changes deliberately deferred

Potential changes to username validation/autofill and body hydration-warning suppression were started, then removed when the user asked to defer the issue. No application-code changes or extra validation test files from that attempt remain. This is a documentation-only update; do not claim the Brave crash or extension warning has been fixed.

### If reopened later

Record Brave version and OS, precise reproduction steps, extensions enabled, and whether the issue occurs with extensions disabled or in another browser. Check `brave://crashes` for a report ID if available. Reproduce with a fresh browser profile without clearing the user's existing saved data. Keep the Grammarly hydration warning and full-browser crash as separate observations until evidence links them. Continue respecting the prohibition on reading environment files or exposing credentials.
