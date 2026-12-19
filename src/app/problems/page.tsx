'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, LockKeyhole, Code2 } from 'lucide-react';
import { useGame } from '@/components/game-provider';
import { DrinkProgress, TimerBoard } from '@/components/timer-board';
import { difficulties, timerView } from '@/lib/timer';
import type { Problem } from '@/lib/types';

type ProblemSet = { scope: string; problems: Problem[]; solved: string[]; error: string };

export default function ProblemsPage() {
  const { state, now, game, client, profile, players, demo, stateError, refresh } = useGame();
  const [problemSet, setProblemSet] = useState<ProblemSet | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [verification, setVerification] = useState<{ scope: string; message: string } | null>(null);
  const view = state ? timerView(state, now) : null;
  const gameId = game?.id;
  const profileId = profile?.id;
  const joined = players.some((p) => p.user_id === profileId);
  const difficulty = state?.difficulty;
  const allowed = Boolean(view?.canAccess && joined && !stateError && !demo);
  const scope = allowed && gameId && profileId && difficulty ? `${gameId}:${profileId}:${difficulty}` : null;
  const currentSet = problemSet?.scope === scope ? problemSet : null;
  const problems = currentSet?.problems ?? [];
  const feedback = verification?.scope === scope ? verification.message : '';

  useEffect(() => {
    if (!client || !gameId || !profileId || !difficulty || !scope) return;
    const controller = new AbortController();
    let pending = false;

    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const [list, evidence] = await Promise.all([
          client.from('game_problems').select('*').eq('game_id', gameId).eq('difficulty', difficulty)
            .order('created_at').abortSignal(controller.signal),
          client.from('problem_solves').select('problem_id').eq('game_id', gameId).eq('user_id', profileId)
            .abortSignal(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setProblemSet((previous) => {
          const cached = previous?.scope === scope ? previous : null;
          // A poll started before verification can return before the new credit is visible in its snapshot.
          const solved = new Set(cached?.solved);
          for (const row of evidence.data ?? []) solved.add(row.problem_id);
          return {
            scope,
            problems: list.error ? cached?.problems ?? [] : list.data,
            solved: [...solved],
            error: list.error?.message ?? evidence.error?.message ?? '',
          };
        });
      } finally {
        pending = false;
      }
    };

    void load();
    const poll = window.setInterval(() => { if (!document.hidden) void load(); }, 10000);
    return () => {
      controller.abort();
      window.clearInterval(poll);
    };
  }, [client, gameId, profileId, difficulty, scope]);

  async function verify(problemId: string) {
    if (!gameId || !scope || verifying) return;
    setVerifying(problemId);
    setVerification(null);
    try {
      const response = await fetch('/api/leetcode/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameId, problemId }),
      });
      const result = await response.json();
      setVerification({ scope, message: result.message ?? 'Could not verify this submission. Ask an admin.' });
      if (response.ok && result.status === 'verified') {
        setProblemSet((previous) => previous?.scope === scope
          ? { ...previous, solved: [...new Set([...previous.solved, problemId])] }
          : previous);
        await refresh();
      }
    } catch {
      setVerification({ scope, message: 'Verification is unavailable. Try again or ask an admin.' });
    } finally {
      setVerifying(null);
    }
  }

  return <>
    <span className="eyebrow lime">ONE SECTION AT A TIME</span>
    <h1 className="page-heading">The problem room<span className="lime">.</span></h1>
    <p className="page-description">Solve on LeetCode, then verify your accepted submission here.</p>
    {profile && !profile.leetcode_verified && <div className="alert" role="status">
      Add your LeetCode handle on <Link className="lime" href={`/me?game=${gameId ?? ''}`}>your dashboard</Link> and ask an admin to confirm it before automatic scoring.
    </div>}
    <div className="problem-stage-tabs">
      {difficulties.map((level, i) => {
        const unlocked = allowed && difficulty === level;
        return <div key={level} className={unlocked ? 'unlocked' : ''}>
          {unlocked ? <Code2 size={17} /> : <LockKeyhole size={17} />}
          <strong>{level}</strong>
          <span>{unlocked ? 'UNLOCKED' : state && i + 1 < state.section ? 'COMPLETED · LOCKED' : 'LOCKED'}</span>
        </div>;
      })}
    </div>
    {!allowed ? <div className="empty-state panel">
      <LockKeyhole size={34} className="amber" />
      <h2>{view && view.due > 0 ? 'Drink checkpoint due' : 'Problems are locked'}</h2>
      <p>{stateError || (!profile ? 'Sign in and join the game to access problems.'
        : !joined ? 'Join this game from the overview first.'
        : view?.phase === 'break' ? 'Enjoy the break. The next set unlocks when the host starts the next section.'
        : view?.phase === 'awaiting_start' ? 'The break has ended. An admin must start the next section.'
        : view?.phase === 'finished' || view?.phase === 'closed' ? 'The game is over. Problem sets are closed.'
        : view?.due ? 'Log one drink for each overdue checkpoint to return to the active problem set.'
        : 'An admin will start the easy section for everyone.')}</p>
      {!profile && <Link className="button" href="/login">Sign in</Link>}
      {view && view.due > 0 && <DrinkProgress />}
    </div> : <>
      <DrinkProgress />
      <div className="section-title problem-list-title">
        <h2 className="capitalize">{difficulty} problems</h2>
        {currentSet && <span className="pill">{problems.length} AVAILABLE</span>}
      </div>
      {!currentSet ? <div className="page-loading">Loading unlocked problems…</div>
        : problems.length > 0 ? <ol className="problem-list">
          {problems.map((problem, i) => {
            const solved = currentSet.solved.includes(problem.id);
            return <li key={problem.id}>
              <span className="mono">{String(i + 1).padStart(2, '0')}</span>
              <strong>{problem.title}</strong>
              <a className="text-button lime" href={problem.url} target="_blank" rel="noopener noreferrer">
                Open problem <ArrowUpRight size={16} />
              </a>
              <button className="button secondary button-small"
                disabled={Boolean(verifying) || solved || !profile?.leetcode_verified}
                onClick={() => void verify(problem.id)}>
                {solved ? 'Verified ✓' : verifying === problem.id ? 'Checking…' : 'Verify solution'}
              </button>
            </li>;
          })}
        </ol>
        : !currentSet.error && <div className="empty-state panel">
          <Code2 size={30} />
          <p>The admin hasn’t added problems for this section yet.</p>
        </div>}
      {currentSet?.error && <div className="alert error problem-feedback" role="alert">{currentSet.error}</div>}
      <div role="status">{feedback && <div className="alert problem-feedback">{feedback}</div>}</div>
    </>}
    <div className="problem-timer"><TimerBoard /></div>
    <p className="problem-note">Previously opened LeetCode tabs remain outside this app’s control. In-person rules apply.</p>
  </>;
}
