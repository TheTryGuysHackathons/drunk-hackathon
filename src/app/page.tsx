'use client';
import Link from 'next/link';
import { ArrowUpRight, Beer, Code2, Users } from 'lucide-react';
import { useGame } from '@/components/game-provider';
import { GlowCard } from '@/components/ui/glow-card';
import { Spotlight } from '@/components/ui/spotlight';
import { Leaderboard } from '@/components/leaderboard';
import { TimerBoard } from '@/components/timer-board';

export default function Home() {
  const { game, players, profile, loading, demo, busy, mutate } = useGame();
  const joined = players.some((p) => p.user_id === profile?.id);
  const stats = [
    { label: 'IN THE ROOM', value: players.length, unit: 'players', icon: Users, color: 'lime', detail: 'Good company, better competition' },
    { label: 'PROBLEMS CRACKED', value: players.reduce((s, p) => s + p.problems, 0), unit: 'solutions', icon: Code2, color: 'violet', detail: 'One accepted solution at a time' },
    { label: 'DRINKS LOGGED', value: players.reduce((s, p) => s + p.drinks, 0), unit: 'cheers', icon: Beer, color: 'amber', detail: 'Here’s to the next great idea' },
  ];
  return <>
    <section className="hero hero-compact"><Spotlight /><div className="hero-copy"><h1>{game?.name ?? 'Game overview'}</h1>{game?.description && <p>{game.description}</p>}<div className="hero-actions">{profile && game?.is_active && !joined ? <button className="button" disabled={busy} onClick={() => void mutate('join_game', { p_game_id: game.id }, 'You joined the game.')}>Join game <ArrowUpRight size={17} /></button> : <Link className="button" href={profile ? `/me?game=${game?.id ?? ''}` : '/login'}>{profile ? 'My dashboard' : 'Sign in / Join'}<ArrowUpRight size={17} /></Link>}<Link className="text-button lime" href={`/rules${game ? `?game=${game.id}` : ''}`}>How to play ↗</Link></div></div></section>
    {loading ? <div className="page-loading">Loading the standings…</div> : <>
      <section className="stats-grid" aria-label="Game totals">{stats.map((stat) => <GlowCard key={stat.label} className="stat-card"><div className="stat-top"><span className="mono">{stat.label}</span><stat.icon className={stat.color} size={19} /></div><div className="stat-value">{stat.value}<span>{stat.unit}</span></div></GlowCard>)}</section>
      <TimerBoard />
      <section id="leaderboards"><div className="section-title"><div><div className="eyebrow muted">A LITTLE FRIENDLY RIVALRY</div><h2>The night, by the numbers<span className="lime">.</span></h2></div><span className="live-badge"><span className="status-dot" />{demo ? 'SAMPLE STANDINGS' : game?.is_active ? 'UPDATES EVERY 5S' : 'FINAL STANDINGS'}</span></div>{!game ? <div className="empty-state panel"><Code2 size={30} /><strong>Your next great night starts here.</strong><p>{profile?.is_admin ? 'Create your first game in admin controls.' : 'An admin will create the first game. Check back soon.'}</p>{profile?.is_admin && <Link href="/admin" className="button">Create a game</Link>}</div> : <div className="leaderboards-grid"><Leaderboard players={players} field="problems" userId={profile?.id} /><Leaderboard players={players} field="drinks" userId={profile?.id} /></div>}</section>
    </>}
  </>;
}
