'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Beer, Code2, Minus, Plus, Shield } from 'lucide-react';
import { useGame } from '@/components/game-provider';
import { GlowCard } from '@/components/ui/glow-card';
import type { ScoreField } from '@/lib/types';
import { AdminTimings, TimingFields, timingSettings } from '@/components/admin-timings';
import { AdminProblems } from '@/components/admin-problems';

export default function AdminPage() {
  const { profile, game, players, loading, busy, mutate } = useGame();
  const [search, setSearch] = useState('');
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const ok = await mutate('create_game', { p_name: String(data.get('name')), p_description: String(data.get('description')), p_settings: timingSettings(data) }, 'New game created. Select it in the game menu to add problems and start.');
    if (ok) form.reset();
  }
  if (loading) return <div className="page-loading">Checking admin access…</div>;
  if (!profile?.is_admin) return <div className="empty-state panel"><Shield size={34} className="lime" /><h1>For the hosts.</h1><p>This page is available to administrators.</p><Link className="button" href={profile ? '/' : '/login'}>{profile ? 'Back to overview' : 'Sign in'}</Link></div>;
  return <><span className="eyebrow lime">BEHIND THE SCENES</span><h1 className="page-heading">You call the shots<span className="lime">.</span></h1><p className="page-description">Verify solutions, correct counters, and keep the night running.</p><GlowCard className="form-card admin-create"><h2>Create a game</h2><form className="create-game-form" onSubmit={create}><label>Game name<input name="name" required maxLength={80} placeholder="Friday Night Hack" /></label><label>Description<input name="description" maxLength={240} placeholder="Set the mood for the night…" /></label><TimingFields /><button className="button" disabled={busy}><Plus size={16} /> Create game</button></form></GlowCard>{game && <AdminTimings />}{game && <GlowCard className="admin-table-card"><div className="admin-title"><div><h2>{game.name}</h2><p>{players.length} players · {game.is_active ? 'Active game' : 'Game ended'}</p></div><button className="button secondary" disabled={busy} onClick={() => void mutate('set_game_active', { p_game_id: game.id, p_active: !game.is_active }, game.is_active ? 'Game ended. Scores remain visible.' : 'Game reopened.')}>{game.is_active ? 'End game' : 'Reopen game'}</button></div><label className="search-label">Find a player<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search usernames…" /></label><p className="admin-correction-note">These controls correct scoreboard totals. Players clear drink checkpoints using their own Log a drink button.</p><div className="table-scroll"><table><thead><tr><th>Player</th><th><Code2 size={15} /> Problems solved</th><th><Beer size={15} /> Drinks</th></tr></thead><tbody>{players.filter((p) => p.profiles.username.toLowerCase().includes(search.toLowerCase())).map((player) => <tr key={player.user_id}><td><span className="avatar mini">{player.profiles.username.slice(0, 2).toUpperCase()}</span>{player.profiles.username}</td>{(['problems', 'drinks'] as ScoreField[]).map((field) => <td key={field}><div className="stepper"><button className="icon-button" disabled={busy || player[field] === 0} aria-label={`Decrease ${field} for ${player.profiles.username}`} onClick={() => void mutate('adjust_score', { p_game_id: game.id, p_user_id: player.user_id, p_field: field, p_delta: -1 }, `${player.profiles.username}’s ${field} updated.`)}><Minus size={16} /></button><span>{player[field]}</span><button className="icon-button" disabled={busy} aria-label={`Increase ${field} for ${player.profiles.username}`} onClick={() => void mutate('adjust_score', { p_game_id: game.id, p_user_id: player.user_id, p_field: field, p_delta: 1 }, `${player.profiles.username}’s ${field} updated.`)}><Plus size={16} /></button></div></td>)}</tr>)}</tbody></table>{players.length === 0 && <div className="empty-state"><p>No players yet. Share the game and have them join.</p></div>}</div></GlowCard>}<AdminProblems /></>;
}
