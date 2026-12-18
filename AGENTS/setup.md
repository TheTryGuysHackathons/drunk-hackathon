# Local and Supabase setup

Current launch mode: **open email/password signup with automatic confirmation**. No Resend setup or domain purchase is needed. See [private-launch.md](private-launch.md) for the Render settings and remaining live verification.

1. Run `npm install` and `npm run dev`. Open http://localhost:3000. Without environment variables this is an explicitly labeled, read-only preview.
2. Create a Supabase project. In the SQL Editor, run migrations `001_initial.sql`, `002_sections_and_problems.sql`, and `003_schema_hardening.sql` from `supabase/migrations/`, in that order, once each. These migrations are not idempotent. If you already applied 001 and 002, run only 003 next. Migration 003 renames the admin column to `is_admin`; use the updated application with all three migrations. Optionally run the read-only `supabase/audit_schema.sql` to inspect deployed constraints, grants, indexes, and RLS.
3. Copy `.env.example` to `.env.local`. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the Supabase project settings. Use the public publishable key, never a secret/service-role key. Restart Next.js after changing environment variables.
4. Under Authentication > URL Configuration, set Site URL to `http://localhost:3000` and add `http://localhost:3000/auth/confirm` to Redirect URLs, then save. No production deployment is needed at this stage. The user plans to host on Render: once the actual HTTPS Render/custom-domain URL exists, set that as Site URL and add its `/auth/confirm` URL. The current email template uses SiteURL, so confirmation emails will follow whichever Site URL is configured.
5. In Authentication > Sign In / Providers > Email, turn **Confirm email** off and save. Keep the Email provider and **Allow new users to sign up** enabled; keep anonymous sign-ins off. No SMTP or email-template changes are needed for this launch. Keep Supabase's minimum password length at least 8. Supabase automatically confirms new signups when confirmation is off: https://supabase.com/docs/guides/auth/general-configuration.
6. Create an account through `/login`, choosing a unique public username, email, and password. You should be signed in immediately without opening an email. If an earlier test account is still unconfirmed, manually confirm that account in Authentication > Users rather than deleting its scores.
7. Grant the first admin manually in the SQL Editor (substitute your username):

```sql
update public.profiles set is_admin = true where lower(username) = lower('your_username');
```

Refresh the app. The Admin controls link appears. You may also edit the boolean in the Table Editor. Set it back to false to revoke admin access; RPCs check the database flag on every call, including existing sessions.

8. Open `/admin` and create a game with your preferred section durations, drink intervals, and break length. Select the new game in the game picker, then bulk-import your desired easy/medium/hard LeetCode problems. There is no maximum of 25; 25 is a target per difficulty. Join the game from the overview, and have other signed-in players join too.
9. Press **Start easy** to start the shared game clock. After each automatic break, press **Start medium** or **Start hard** to resume for everyone. Each player clears due drink checkpoints with their own **Log a drink** button. See [timers-and-problems.md](timers-and-problems.md) for full rules and behavior.

## Integration smoke test

The email-provider information below is optional future configuration. For the accepted automatic-confirmation launch, skip SMTP and templates.

Email-template prerequisite: new free-plan Supabase projects require custom SMTP (or another supported custom email sender/paid plan) before template editing. The user encountered this restriction during step 5; earlier advice did not identify this prerequisite. Configure the sender before editing the Confirm signup template. Reference: https://supabase.com/docs/guides/auth/auth-email-templates.

If choosing Resend, its official Supabase instructions require a verified sending domain and API key. Set sender name to `git tipsy`, sender email to an address at that verified domain (for example `auth@your-domain.com`), host to `smtp.resend.com`, port to `465`, username to `resend`, and password to the Resend API key. The example domain/address are placeholders, not configured credentials. Enter the credentials directly into Supabase SMTP Settings; SMTP delivery does not require adding secrets to this Next.js app or configuring SMTP in Render. No production website is needed to verify a domain and use SMTP, but domain ownership and the provider's DNS verification are needed. Reference: https://resend.com/docs/send-with-supabase-smtp.

For local development without email delivery, Confirm email can instead be disabled in the Email provider settings. New signups are then confirmed immediately and the template step can be skipped temporarily. Enable confirmations and configure delivery/template before relying on verified email addresses.

If the email-template editor says it cannot find a template named `{{ .ConfirmationURL }}`, first check the custom-sender entitlement above. The placeholder itself is a variable inside the HTML message, not a template name, search value, or dashboard URL. Once template editing is available, choose **Confirm signup**, edit the HTML/source, and replace the link there. If easier, replace the entire message body with a heading and the example confirmation anchor from step 5, then save. If the built-in template itself still fails to open, inspect a screenshot of the dashboard rather than assuming this is an application or database error.

Automated local checks: `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. For desktop/mobile preview navigation, install Chromium with `npx playwright install chromium` and run `npm run test:browser`. Playwright starts the development server if one is not already running. Browser tests expect preview mode (Supabase environment variables unset); they do not create live accounts.

- Sign up two users. Verify duplicate usernames with different case are rejected and neither can choose admin status in signup metadata.
- Verify new signups sign in immediately without receiving a confirmation email. Sign out, sign back in with the correct password, and verify a wrong password fails.
- Promote one user manually. Have both users join a game. Verify normal users can increment only their own drinks on `/me`, and their coding totals have no edit controls.
- From the admin list, increment/decrement both counters. Decrement at zero is disabled; RPC also clamps at zero. Ensure both leaderboards reflect changes after polling, including ties.
- As the ordinary user, attempt direct table updates and `adjust_score` RPC calls: both must fail. `increment_drinks` accepts only a game ID, never another user's ID or a delta.
- Create a second game, join it, and verify scores start at zero and remain independent of the first game. Reload a `?game=` URL and check selection is preserved.
- End a game. Joining/logging should fail; public standings should remain accessible. Admin corrections and reopening should work.
- Verify players can see only easy problems after the admin starts easy; wait for a drink checkpoint and confirm links lock until that player logs a drink. Early drinks must not prepay later checkpoints. Settings should reject edits after the first start.
- At section end, verify the configured break countdown starts and all problem sets lock. At break expiry, verify the next set remains locked until an admin starts it. Prior difficulties must stay hidden after the next starts. After hard ends, players should still be able to log the final drink until an admin manually closes the game.
- Import more than 25 problems into one difficulty. Verify all are listed for the active section, duplicates are skipped, edits persist, and non-admin direct API requests cannot read future/previous problem rows or write problem data.
- Sign out, verify personal/admin access is gated, and confirm public leaderboard reads still work.
- Check mobile layout, keyboard focus, signup errors, email confirmation, and reduced-motion preference.

## Deployment

Deploy to a Next.js-compatible Node host, configure the same public environment variables at build time, set the Supabase Site URL and confirmation redirect to the deployment's HTTPS domain, and run the migration in the intended Supabase project. `npm run build` then `npm start` serves production locally. This repository does not auto-provision or deploy Supabase resources.
