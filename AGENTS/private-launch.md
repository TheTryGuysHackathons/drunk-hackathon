# Private friend-group launch

## Accepted launch decisions

The user wants the app ready for production by tomorrow and explicitly chose **automatic signup confirmation** instead of configuring Resend/domain/email verification. They also explicitly chose **open signup with a privately shared link**, declining an email allowlist. Do not introduce an allowlist, invite codes, mandatory email verification, or a new migration for these choices.

Automatic confirmation skips verification of email ownership. It does not skip email/password authentication or grant admin rights. Supabase still stores and verifies passwords, and the existing profile trigger always defaults `is_admin` to false. Signup still requires a unique player-selected username. Anyone who obtains the link can register under this chosen open-signup policy.

Resend setup is superseded for this launch. No SMTP provider, sending domain, Resend SDK, app secret, or email template customization is needed. The existing `/auth/confirm` handler remains for potential future use, but the current signup flow does not direct players to email verification. The no-session fallback directs them to sign in or contact the host instead of looking for an email. A legacy unconfirmed-account login reports that the host must activate the account.

## Supabase dashboard settings the host must apply

1. In **Authentication > Sign In / Providers > Email** (provider-specific settings), turn **Confirm email** off and save. Keep the Email provider enabled.
2. Back out of the Email provider editor to the main **Authentication > Sign In / Providers** page. Look for the **User Signups** section near the top, above the provider list, and enable **Allow new users to sign up**, then save. This is separate from the **Confirm email** toggle inside the Email provider. Keep anonymous sign-ins off; these are regular password accounts.
3. Set the minimum password length to at least 8 to match the app's signup minimum.
4. Keep the Site URL as `http://localhost:3000` while testing locally. After deployment, change it to the actual Render HTTPS URL. Future confirmation/recovery flows can use the matching redirect allowlist; this launch does not send confirmation emails.
5. Ensure migrations 001–006 have been applied in order. Automatic email confirmation is still only a dashboard setting; migrations 004–006 add LeetCode verification, admin round controls, and the checkpoint wheel.

This is a hosted Supabase Auth setting, not a client flag or a database-row default. It must be changed in the dashboard (or through authorized administrative tooling); frontend code cannot enable it. The assistant has not accessed or changed the live setting.

Existing test accounts created before the toggle may still be unconfirmed. If login reports the account is inactive, use Supabase Authentication > Users to manually confirm that account before retrying. Do not delete/recreate an established player account just to confirm it, because profile/membership deletion cascades to scores/checkpoints. The host can manage account/password issues through Supabase's dashboard; no email recovery UI or SMTP-based password recovery is configured for this launch.

Sources: https://supabase.com/docs/guides/auth/general-configuration and https://supabase.com/docs/guides/auth/auth-email-templates.

## Render deployment

The target is a **Node.js Web Service**, because this Next.js app uses server-side cookie refresh and route handlers. A static-site export is not appropriate.

| Render setting | Value |
| --- | --- |
| Runtime | Node |
| Root directory | Repository root |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Node version | A current supported Node 22.18+ or Node 24 release |
| Public Supabase URL | Set `NEXT_PUBLIC_SUPABASE_URL` in Render's Environment settings |
| Public Supabase publishable key | Set `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Render's Environment settings |
| Verification server credential | Set `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`), server-only |

The two public variables must be present **before the build**, because Next.js bundles them into browser code. Changing them requires rebuilding/redeploying. Never use the server secret as either public variable. The separate server credential is used only by the verification API to award trusted points and is never included in browser code. No Resend key is needed. Do not paste secrets into repository files or chat, and continue honoring the user's ban on reading `.env` files.

The existing start script binds to `0.0.0.0`; Next.js uses Render's `PORT` environment variable. The app requires a working Supabase connection for production: `next.config.ts` rejects production builds/starts with missing public Supabase configuration, identifying variable names without printing values. Read-only sample mode remains available in development.

Sources: https://render.com/docs/deploy-nextjs-app, https://render.com/docs/configure-environment-variables, https://render.com/articles/how-to-deploy-next-js-applications-with-ssr-and-api-routes.

## First game and launch verification

After the host updates Auth settings, create an account at `/login` using a username, email, and password. Signup should immediately sign in and load the overview without an email. Sign out and sign back in with the same credentials; a wrong password must fail. Do not claim this live check passed until it is performed against the intended Supabase project.

Promote only the host through privileged SQL:

```sql
update public.profiles set is_admin = true where lower(username) = lower('your_username');
```

Refresh, create a game in `/admin`, import the desired problem sets, join the game, and have friends join before starting easy. Confirm player/admin permissions and timer/problem gating using the smoke test in `setup.md`. Run the same signup/sign-out/login check at the deployed Render HTTPS URL before sharing it.

Local lint, TypeScript, SQL/logic tests, production compilation, and configuration checks do not prove that the host's Supabase Auth settings or a Render deployment are configured correctly. No deployment, live accounts, remote migrations, or live data changes have been performed by the assistant as part of this launch preparation.

Launch-preparation validation passed: `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. A separate direct import of `next.config.ts` with production mode and the two public variables explicitly unset verified that missing production configuration is rejected; this check did not load or inspect environment files. Browser preview tests were not rerun because they expect an unconfigured development preview rather than the host's connected project. No remote signup or deployed smoke test is claimed.
