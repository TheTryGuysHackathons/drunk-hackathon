'use client';

import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useGame } from './game-provider';
import { GlowCard } from './ui/glow-card';
import { validLeetcodeUsername } from '@/lib/leetcode';

export function LeetcodeAccount() {
  const { profile, busy, mutate } = useGame();
  const [error, setError] = useState('');
  if (!profile) return null;
  return <GlowCard className="form-card leetcode-account"><h2>LeetCode account</h2><p className="field-description">Save your handle, then ask an admin to confirm it. Solve on LeetCode and use Verify in the problem room.</p><form key={profile.leetcode_username ?? 'new'} onSubmit={async (event) => {
    event.preventDefault(); setError('');
    const username = String(new FormData(event.currentTarget).get('leetcode_username')).trim();
    if (!validLeetcodeUsername(username)) { setError('Enter your LeetCode username, not a profile URL.'); return; }
    await mutate('set_leetcode_username', { p_username: username }, 'LeetCode username saved. An admin can now confirm it.');
  }}><label>LeetCode username<input name="leetcode_username" required maxLength={40} defaultValue={profile.leetcode_username ?? ''} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="your_leetcode_handle" /></label><div className="account-actions"><span className={`pill ${profile.leetcode_verified ? 'live-pill' : ''}`}>{profile.leetcode_verified ? 'CONFIRMED' : 'AWAITING ADMIN'}</span>{profile.leetcode_username && <a className="text-button lime" target="_blank" rel="noopener noreferrer" href={`https://leetcode.com/u/${encodeURIComponent(profile.leetcode_username)}/`}>Profile <ExternalLink size={15} /></a>}<button className="button secondary" disabled={busy}>Save handle</button></div>{error && <p className="alert error" role="alert">{error}</p>}</form></GlowCard>;
}
