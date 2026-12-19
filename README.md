# git tipsy — Drunk Hackathon

A Next.js + Supabase hackathon game with credential login, player-chosen usernames, separate game leaderboards for drinks and coding problems, personal drink logging, and manual admin score controls.

```sh
npm install
npm run dev
```

Open http://localhost:3000. Without Supabase configuration, the site displays a labeled read-only preview.

Complete project context is in [AGENTS/README.md](AGENTS/README.md), with [setup instructions](AGENTS/setup.md) and [architecture](AGENTS/architecture.md). Apply SQL migrations 001–006 in order, configure the public Supabase settings, sign up with your LeetCode handle, and manually set `profiles.is_admin` to grant admin access. Automatic solve verification also requires the server-only `SUPABASE_SECRET_KEY`; see the setup guide.

For the friend-group launch, disable **Confirm email** in Supabase while keeping email/password signup enabled. No SMTP is required. Production builds require the two public Supabase variables. See [Render launch instructions](AGENTS/private-launch.md).
