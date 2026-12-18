'use client';
import { Beer, Code2, Trophy } from 'lucide-react';
import { GlowCard } from './ui/glow-card';
import { rankPlayers, playerRank } from '@/lib/scores';
import type { Player, ScoreField } from '@/lib/types';

export function Leaderboard({ players, field, userId }: { players: Player[]; field: ScoreField; userId?: string }) {
  const coding = field === 'problems';
  const sorted = rankPlayers(players, field);
  return <GlowCard className={`leaderboard ${coding ? 'coding' : 'drinking'}`}>
    <div className="leaderboard-header"><div className={`section-icon ${coding ? 'violet' : 'amber'}`}>{coding ? <Code2 size={21} /> : <Beer size={21} />}</div><div><h2>{coding ? 'The code club' : 'The sip squad'}</h2><p>{coding ? 'Turning caffeine & chaos into solutions.' : 'Keeping spirits high. Literally.'}</p></div><span className="pill">{coding ? 'PROBLEMS' : 'DRINKS'}</span></div>
    <div className="table-heading mono"><span>RANK / PLAYER</span><span>{coding ? 'SOLVED' : 'SIPS'}</span></div>
    {sorted.length === 0 ? <div className="empty-state"><Trophy size={27} /><strong>The podium is open.</strong><p>Join this game to put your name on the board.</p></div> : <ol className="ranking-list">{sorted.map((player, i) => {
      const rank = playerRank(players, player.user_id, field)!;
      return <li key={player.user_id} className={player.user_id === userId ? 'is-you' : ''}><span className={`rank rank-${rank}`}>{rank === 1 ? <Trophy size={17} /> : String(rank).padStart(2, '0')}</span><span className={`avatar avatar-${i % 6}`}>{player.profiles.username.slice(0, 2).toUpperCase()}</span><span className="player-name">{player.profiles.username}{player.user_id === userId && <small>YOU</small>}{rank === 1 && <span className="leader-tag">{coding ? 'IN THE ZONE' : 'TOP SIPS'}</span>}</span><span className="score">{player[field]}<span>{coding ? 'solved' : 'drinks'}</span></span></li>;
    })}</ol>}
    <div className="leaderboard-footer"><span className="status-dot" />{coding ? 'Manually verified. Bragging rights earned.' : 'Every sip has a story.'}</div>
  </GlowCard>;
}
