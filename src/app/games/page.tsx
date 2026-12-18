'use client';
import Link from 'next/link';
import { ArrowUpRight, Code2 } from 'lucide-react';
import { useGame } from '@/components/game-provider';
import { GlowCard } from '@/components/ui/glow-card';

export default function GamesPage() {
  const { games, profile, loading } = useGame();
  return <><span className="eyebrow lime">THERE’S ALWAYS ROOM FOR ONE MORE</span><h1 className="page-heading">Pick your party<span className="lime">.</span></h1><p className="page-description">Different games. Fresh leaderboards. Same good company.</p>{profile?.is_admin && <Link href="/admin" className="button">Create a game <ArrowUpRight size={16} /></Link>}{loading ? <div className="page-loading">Finding your games…</div> : games.length === 0 ? <div className="empty-state panel"><Code2 size={30} /><h2>The room is yours.</h2><p>An admin can create the first game.</p></div> : <div className="games-grid">{games.map((game) => <GlowCard key={game.id} className="game-card"><div className="game-card-top"><span className="section-icon"><Code2 size={23} /></span><span className={`pill ${game.is_active ? 'live-pill' : ''}`}>{game.is_active ? 'ACTIVE' : 'ENDED'}</span></div><h2>{game.name}</h2><p>{game.description || 'A fresh game. A new story.'}</p><Link className="text-button lime" href={`/?game=${game.id}`}>View game <ArrowUpRight size={16} /></Link></GlowCard>)}</div>}</>;
}
