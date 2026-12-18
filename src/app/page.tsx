'use client';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight, Beer, Code2, Command, Sparkles, Users } from 'lucide-react';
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
    <section className="hero"><Spotlight /><div className="hero-copy"><div className="hero-kicker mono"><span className="small-line" /> THE UNOFFICIAL AFTER-HOURS SPORT</div><h1>Good code.<br />Great <span className="hero-highlight">spirits.<svg viewBox="0 0 270 13" aria-hidden="true"><path d="M3 9 Q125 -3 265 7" /></svg></span></h1><p>{game ? game.description || 'Solve a problem. Raise a glass. See where the night takes you.' : 'Your hackathon just got a little more interesting.'}</p><div className="hero-actions">{profile && game?.is_active && !joined ? <button className="button" disabled={busy} onClick={() => void mutate('join_game', { p_game_id: game.id }, 'You’re in! Welcome to the game.')}>Join this game <ArrowUpRight size={17} /></button> : <Link className="button" href={profile ? `/me?game=${game?.id}` : '/login'}>{profile ? 'My dashboard' : 'Get in on the fun'}<ArrowUpRight size={17} /></Link>}<a href="#leaderboards" className="text-button">Check the standings <ArrowDown size={14} /></a></div><div className="hero-footnote"><span className="avatar-stack">{['NU', 'GI', 'SU', 'BR'].map((x, i) => <span key={x} className={`avatar avatar-${i}`}>{x}</span>)}</span><span>A little code. A little chaos. <strong>All in good company.</strong></span></div></div>
      <div className="hero-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="floating-symbol symbol-one">{'{ }'}</div><div className="floating-symbol symbol-two">++</div><div className="terminal-art"><div className="terminal-title"><span /><span /><span /><small>the-perfect-night.ts</small></div><div className="terminal-code"><span className="code-comment">{'// a recipe for a good time'}</span><br /><span className="code-purple">const</span> tonight = {'{'}<br />&nbsp;&nbsp;code: <span className="code-green">true</span>,<br />&nbsp;&nbsp;company: <span className="code-yellow">&quot;excellent&quot;</span>,<br />&nbsp;&nbsp;spirits: <span className="code-yellow">&quot;high&quot;</span>,<br />{'}'};<br /><br /><span className="code-purple">await</span> makeMemories(tonight);<span className="cursor" /></div><div className="terminal-status"><span className="status-dot" /> Compiled with good vibes <Command size={12} /></div></div><div className="cheers-sticker"><Beer size={29} /><span>git commit<br /><strong>-m &quot;cheers&quot;</strong></span><Sparkles size={16} /></div></div>
    </section>
    {loading ? <div className="page-loading">Loading the standings…</div> : <>
      <section className="stats-grid" aria-label="Game totals">{stats.map((stat) => <GlowCard key={stat.label} className="stat-card"><div className="stat-top"><span className="mono">{stat.label}</span><stat.icon className={stat.color} size={19} /></div><div className="stat-value">{stat.value}<span>{stat.unit}</span></div><p>{stat.detail}</p></GlowCard>)}</section>
      <TimerBoard />
      <section id="leaderboards"><div className="section-title"><div><div className="eyebrow muted">A LITTLE FRIENDLY RIVALRY</div><h2>The night, by the numbers<span className="lime">.</span></h2></div><span className="live-badge"><span className="status-dot" />{demo ? 'SAMPLE STANDINGS' : game?.is_active ? 'UPDATES EVERY 5S' : 'FINAL STANDINGS'}</span></div>{!game ? <div className="empty-state panel"><Code2 size={30} /><strong>Your next great night starts here.</strong><p>{profile?.is_admin ? 'Create your first game in admin controls.' : 'An admin will create the first game. Check back soon.'}</p>{profile?.is_admin && <Link href="/admin" className="button">Create a game</Link>}</div> : <div className="leaderboards-grid"><Leaderboard players={players} field="problems" userId={profile?.id} /><Leaderboard players={players} field="drinks" userId={profile?.id} /></div>}</section>
      <div className="how-strip"><span className="section-icon"><Sparkles size={19} /></span><div><strong>The rules? Keep it simple.</strong><p>Pick a game. Solve some problems. Log your drinks. Let the leaderboard do the talking.</p></div><Link href={`/me${game ? `?game=${game.id}` : ''}`}>Let’s go <ArrowUpRight size={16} /></Link></div>
    </>}
  </>;
}
