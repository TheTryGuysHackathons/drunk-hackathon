'use client';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Terminal } from 'lucide-react';
import { useGame } from '@/components/game-provider';
import { GlowCard } from '@/components/ui/glow-card';
import { validLeetcodeUsername } from '@/lib/leetcode';

export default function LoginPage() {
  const { client, demo, profile } = useGame();
  const params = useSearchParams();
  const router = useRouter();
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(params.get('error') ? 'That link is invalid or expired. Please sign in with your email and password.' : '');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!client) return;
    setBusy(true); setError(''); setMessage('');
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    try {
      if (signup) {
        const leetcodeUsername = String(form.get('leetcode_username')).trim();
        if (!validLeetcodeUsername(leetcodeUsername)) throw new Error('Enter a valid LeetCode username, not a profile URL.');
        const { data, error } = await client.auth.signUp({ email, password, options: { data: { username: String(form.get('username')).trim(), leetcode_username: leetcodeUsername } } });
        if (error) throw error;
        if (data.session) { router.push('/'); router.refresh(); }
        else setMessage('We couldn’t sign you in automatically. Try the Sign in tab, or contact the host for help.');
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error?.code === 'email_not_confirmed') throw new Error('Your account is not active yet. Ask the host to activate it.');
        if (error) throw error;
        router.push('/'); router.refresh();
      }
    } catch (e) { const detail = e instanceof Error ? e.message : 'Unable to sign in.'; setError(detail.includes('Database error') ? 'Could not create your account. Check that your display name and LeetCode handle are valid and not already linked to another player.' : detail); }
    finally { setBusy(false); }
  }
  return <div className="narrow-page"><span className="eyebrow lime">YOUR NEXT GREAT NIGHT</span><h1>{profile ? 'You’re already in.' : signup ? 'Find your people.' : 'Back for another round?'}</h1><p className="page-description">{signup ? 'Create an account. Pick your handle. Join the fun.' : 'A few commits and familiar faces are waiting.'}</p><GlowCard className="form-card">{demo ? <div className="setup-card"><Terminal className="lime" size={30} /><h2>Let’s connect the party.</h2><p>Authentication is ready to connect to your Supabase project.</p><ol><li>Run SQL migrations <code>001</code> through <code>005</code> from <code>supabase/migrations/</code> in order in your Supabase SQL editor.</li><li>Copy <code>.env.example</code> to <code>.env.local</code> and fill in your project URL and publishable key.</li><li>Restart the app, then create your account here.</li></ol><p>Full instructions, including admin setup, are in <code>AGENTS/setup.md</code>.</p><Link className="text-button lime" href="/">Back to the preview <ArrowUpRight size={16} /></Link></div> : profile ? <Link className="button" href="/me">Go to my dashboard <ArrowUpRight size={17} /></Link> : <><div className="auth-tabs"><button className={!signup ? 'selected' : ''} onClick={() => { setSignup(false); setError(''); setMessage(''); }}>Sign in</button><button className={signup ? 'selected' : ''} onClick={() => { setSignup(true); setError(''); setMessage(''); }}>Create account</button></div><form onSubmit={submit}>{signup && <label>Username<input name="username" required minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]{3,24}" placeholder="your_legendary_handle" autoComplete="username" /><small>3–24 letters, numbers, or underscores. This is your public name.</small></label>}{signup && <label>LeetCode username<input name="leetcode_username" required maxLength={40} placeholder="your_leetcode_handle" autoComplete="off" autoCapitalize="none" spellCheck={false} /><small>Used to verify accepted solutions. Enter your handle, not a URL.</small></label>}<label>Email<input name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></label><label>Password<input name="password" type="password" required minLength={signup ? 8 : 1} autoComplete={signup ? 'new-password' : 'current-password'} placeholder={signup ? 'At least 8 characters' : 'Your password'} /></label>{error && <div className="alert error" role="alert">{error}</div>}{message && <div className="alert success" role="status">{message}</div>}<button className="button full" disabled={busy}>{busy ? 'One moment…' : signup ? 'Create my account' : 'Let me in'}<ArrowUpRight size={17} /></button></form></>}</GlowCard></div>;
}
