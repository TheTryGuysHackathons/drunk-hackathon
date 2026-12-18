'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, LockKeyhole, Code2 } from 'lucide-react';
import { useGame } from '@/components/game-provider';
import { DrinkProgress, TimerBoard } from '@/components/timer-board';
import { difficulties, timerView } from '@/lib/timer';
import type { Problem } from '@/lib/types';

export default function ProblemsPage() {
  const { state, now, game, client, profile, players, demo, stateError, refresh } = useGame();
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [solved, setSolved] = useState<string[]>([]);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [verification, setVerification] = useState('');
  const view = state ? timerView(state, now) : null;
  const joined = players.some((p) => p.user_id === profile?.id);
  const difficulty = state?.difficulty;
  const allowed = Boolean(view?.canAccess && joined && !stateError && !demo);
  const load = useCallback(async () => {
    if (!client || !game || !allowed || !difficulty) { setProblems([]); return; }
    setLoading(true);
    const [{ data, error }, evidence] = await Promise.all([
      client.from('game_problems').select('*').eq('game_id', game.id).eq('difficulty', difficulty).order('created_at'),
      client.from('problem_solves').select('problem_id').eq('game_id', game.id).eq('user_id', profile!.id),
    ]);
    setSolved((evidence.data ?? []).map((row: { problem_id: string }) => row.problem_id));
    setError(error?.message ?? ''); setProblems((data ?? []) as Problem[]); setLoading(false);
  }, [client, game, allowed, difficulty, profile]);
  async function verify(problemId: string) {
    if (!game || verifying) return;
    setVerifying(problemId); setVerification('');
    try {
      const response = await fetch('/api/leetcode/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gameId: game.id, problemId }) });
      const result = await response.json();
      setVerification(result.message ?? 'Could not verify this submission. Ask an admin.');
      if (response.ok && result.status === 'verified') { setSolved((previous) => [...new Set([...previous, problemId])]); await refresh(); }
    } catch { setVerification('Verification is unavailable. Try again or ask an admin.'); }
    finally { setVerifying(null); }
  }
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    const poll = window.setInterval(() => { if (!document.hidden) void load(); }, 10000);
    return () => { window.clearTimeout(timer); window.clearInterval(poll); };
  }, [load]);
  return <><span className="eyebrow lime">ONE SECTION AT A TIME</span><h1 className="page-heading">The problem room<span className="lime">.</span></h1><p className="page-description">Solve on LeetCode, then verify your accepted submission here.</p>{profile && !profile.leetcode_verified && <div className="alert" role="status">Add your LeetCode handle on <Link className="lime" href={`/me?game=${game?.id ?? ''}`}>your dashboard</Link> and ask an admin to confirm it before automatic scoring.</div>}{verification && <div className="alert" role="status">{verification}</div>}<div className="problem-stage-tabs">{difficulties.map((level, i) => <div key={level} className={allowed && difficulty === level ? 'unlocked' : ''}>{allowed && difficulty === level ? <Code2 size={17} /> : <LockKeyhole size={17} />}<strong>{level}</strong><span>{allowed && difficulty === level ? 'UNLOCKED' : state && i + 1 < state.section ? 'COMPLETED · LOCKED' : 'LOCKED'}</span></div>)}</div>{!allowed ? <div className="empty-state panel"><LockKeyhole size={34} className="amber" /><h2>{view && view.due > 0 ? 'Drink checkpoint due' : 'Problems are locked'}</h2><p>{stateError || (!profile ? 'Sign in and join the game to access problems.' : !joined ? 'Join this game from the overview first.' : view?.phase === 'break' ? 'Enjoy the break. The next set unlocks when the host starts the next section.' : view?.phase === 'awaiting_start' ? 'The break has ended. An admin must start the next section.' : view?.phase === 'finished' || view?.phase === 'closed' ? 'The game is over. Problem sets are closed.' : view?.due ? 'Log one drink for each overdue checkpoint to return to the active problem set.' : 'An admin will start the easy section for everyone.')}</p>{!profile && <Link className="button" href="/login">Sign in</Link>}{view && view.due > 0 && <DrinkProgress />}</div> : <><DrinkProgress /><div className="section-title problem-list-title"><h2 className="capitalize">{difficulty} problems</h2><span className="pill">{problems.length} AVAILABLE</span></div>{error && <div className="alert error" role="alert">{error}</div>}{loading ? <div className="page-loading">Loading unlocked problems…</div> : problems.length === 0 ? <div className="empty-state panel"><Code2 size={30} /><p>The admin hasn’t added problems for this section yet.</p></div> : <ol className="problem-list">{problems.filter((p) => p.game_id === game?.id && p.difficulty === difficulty).map((p, i) => <li key={p.id}><span className="mono">{String(i + 1).padStart(2, '0')}</span><strong>{p.title}</strong><a className="text-button lime" href={p.url} target="_blank" rel="noopener noreferrer">Open problem <ArrowUpRight size={16} /></a><button className="button secondary button-small" disabled={Boolean(verifying) || solved.includes(p.id) || !profile?.leetcode_verified} onClick={() => void verify(p.id)}>{solved.includes(p.id) ? 'Verified ✓' : verifying === p.id ? 'Checking…' : 'Verify solution'}</button></li>)}</ol>}</>}<div className="problem-timer"><TimerBoard /></div><p className="problem-note">Previously opened LeetCode tabs remain outside this app’s control. In-person rules apply.</p></>;
}
