'use client';
import { useGame } from '@/components/game-provider';
import { Leaderboard } from '@/components/leaderboard';
import { TimerBoard } from '@/components/timer-board';

export default function ScoreboardPage() {
  const { game, players, profile, loading } = useGame();
  return <><h1 className="page-heading">Scoreboard</h1><p className="page-description">{game?.name ?? 'Select a game to see its standings.'}</p>{loading ? <div className="page-loading">Loading scores…</div> : !game ? <div className="empty-state panel">No games yet.</div> : <><TimerBoard /><div className="leaderboards-grid" id="leaderboards"><Leaderboard players={players} field="problems" userId={profile?.id} /><Leaderboard players={players} field="drinks" userId={profile?.id} /></div></>}</>;
}
