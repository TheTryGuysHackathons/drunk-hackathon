# Resend setup status

**Superseded for this launch:** the user has now explicitly chosen automatic signup confirmation with open signup, privately sharing the app with friends. Resend setup is deferred. See `private-launch.md` for the accepted production launch mode. The earlier proposal below is retained as history, not pending work.

The user explicitly requested following https://resend.com/setup.md to help configure Resend for the application. That source was fetched and read. Existing context establishes the email purpose: Supabase authentication/signup verification, not marketing or an incoming inbox. Follow the source's existing-SMTP integration path: configure Supabase SMTP rather than adding a Resend SDK, app-managed email templates, or a Resend secret to Next.js. The app already has a Supabase confirmation route and template instructions.

The user then asked where to put a Resend API key. For this architecture, enter the sending key directly into **Supabase SMTP Settings > Password**, not the project's environment files. Never request or print a secret in chat. The user's standing ban on reading environment files remains in force.

The user clarified that they **do not own a domain**. No sender name/address or domain is approved yet, and no Resend domain, credentials, templates, DNS changes, or test emails have been created. No Supabase settings have been changed by the assistant. A verified domain is required for the custom SMTP setup serving arbitrary players. Buying/registering a domain requires a separate user decision; do not treat the existing setup request as purchase authorization.

The recommended immediate development option is to leave Resend unconfigured and disable **Confirm email** in Supabase's Email provider settings. That is a user-facing option/instruction, not a change already performed or a choice the user has explicitly accepted. New users then receive a session immediately; email/password authentication and usernames still work. SMTP and the custom confirmation template can be configured later after choosing a domain. Render hosting does not need to be ready before testing local authentication.

If the user chooses to continue with Resend, resume with a domain/DNS provider, a desired sender identity, and secure account access. The setup guide proposes `mail.<domain>` and `git tipsy <auth@mail.<domain>>`; these remain proposals, not configured values. Prepare DNS changes for review before requesting DNS approval, as the Resend guide requires. Do not change any existing mail records speculatively.

## Available access

No callable Resend connector is available in this session. The plugin-management skill was read and its directory search found no installable direct Resend plugin. No plugin was installed or suggested. The source's CLI authentication fallback is available in principle: the user can run `npx resend-cli@latest login` in their own terminal. No CLI login, global MCP configuration, or account access was attempted because the missing domain blocks the intended sending setup. CLI documentation: https://resend.com/docs/cli-agents. Markdown docs URLs linked by setup.md failed in the web tool; their canonical HTML pages were used as the fallback.

## Sources

- Setup workflow: https://resend.com/setup.md
- Domain ownership/verification: https://resend.com/docs/dashboard/domains/introduction
- Supabase SMTP integration: https://resend.com/docs/send-with-supabase-smtp
- Supabase confirmation toggle/template prerequisite: https://supabase.com/docs/guides/auth/auth-email-templates
