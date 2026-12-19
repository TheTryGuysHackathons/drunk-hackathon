'use client';
import Link from 'next/link';
import { Beer, Code2, Plus, Trophy } from 'lucide-react';
import { useGame } from '@/components/game-provider';
import { GlowCard } from '@/components/ui/glow-card';
import { checkpointArgs, oldestDueCheckpoint } from '@/lib/wheel';
import { playerRank } from '@/lib/scores';
import { DrinkProgress } from '@/components/timer-board';
import { LeetcodeAccount } from '@/components/leetcode-account';

export default function MyPage() {
  const { profile, game, players, demo, loading, busy, mutate, state, now } = useGame();
  const player = players.find((p) => p.user_id === profile?.id);
  const due = oldestDueCheckpoint(state, now);
  if (loading) return <div className="page-loading">Loading your dashboard…</div>;
  return <><span className="eyebrow lime">YOUR LITTLE CORNER OF THE NIGHT</span><h1 className="page-heading">{profile ? `Hey, ${profile.username}.` : 'Make yourself at home.'}</h1><div className="page-actions"><p>Track your game progress.</p>{game && <Link className="button secondary" href={`/scoreboard?game=${game.id}`}><Trophy size={17} /> Game leaderboard</Link>}</div>{profile && <LeetcodeAccount />}{!profile ? <GlowCard className="empty-state"><Beer size={35} className="lime" /><h2>Your next round starts here.</h2><p>{demo ? 'Connect Supabase, then create an account to start logging drinks.' : 'Sign in to join a game and track your own drinks.'}</p><Link className="button" href="/login">{demo ? 'Connect Supabase' : 'Sign in or create an account'}</Link></GlowCard> : !game ? <div className="empty-state panel">No games yet. An admin can create one.</div> : !player ? <GlowCard className="empty-state"><Code2 size={32} className="lime" /><h2>{game.name}</h2><p>{game.is_active ? 'You haven’t joined this game yet. Let’s change that.' : 'This game has ended. Choose another active game.'}</p>{game.is_active && <button className="button" disabled={busy} onClick={() => void mutate('join_game', { p_game_id: game.id }, 'You joined the game!')}>Join this game</button>}</GlowCard> : <><DrinkProgress /><div className="personal-grid"><GlowCard className="drink-card"><span className="section-icon amber"><Beer size={25} /></span><span className="eyebrow">YOUR DRINKS THIS GAME</span><div className="big-counter">{player.drinks}</div><p>Log each drink here.</p><button className="button drink-button" disabled={busy || !game.is_active} onClick={() => void mutate(due ? 'log_checkpoint_drink' : 'increment_drinks', due ? checkpointArgs(game.id, due) : { p_game_id: game.id }, 'Drink logged. Cheers!')}><Plus size={21} />{busy ? 'Logging…' : game.is_active ? 'Log a drink' : 'This game has ended'}</button><small>Need a correction? Ask an admin.</small></GlowCard><div className="personal-side"><GlowCard className="personal-stat"><Code2 size={25} className="violet" /><span className="eyebrow">PROBLEMS SOLVED</span><strong>{player.problems}</strong><p>Verified solves and admin adjustments.</p></GlowCard><GlowCard className="personal-stat"><Trophy size={25} className="lime" /><span className="eyebrow">YOUR CODING RANK</span><strong>#{playerRank(players, profile.id, 'problems')}</strong><p>Out of {players.length} players. You’ve got this.</p></GlowCard></div></div></>}</>;
}
