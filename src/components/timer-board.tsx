'use client';

import Link from 'next/link';
import { Beer, Clock3, Play, Timer, SkipForward } from 'lucide-react';
import { useGame } from './game-provider';
import { CheckpointActions } from './checkpoint-actions';
import { GlowCard } from './ui/glow-card';
import { difficulties, formatTime, timerView } from '@/lib/timer';

export function DrinkProgress() {
  const { state, now, profile, game, players } = useGame();
  if (!state || !profile || !game || !players.some((p) => p.user_id === profile.id)) return null;
  const view = timerView(state, now);
  const total = view.sectionTotal || Math.ceil((state.sections[state.section - 1]?.duration_seconds ?? 0) / (state.sections[state.section - 1]?.interval_seconds ?? 1));
  return <div className={`drink-progress ${view.due > 0 ? 'drink-due' : ''}`}>
    <div><span className="eyebrow"><Beer size={14} /> {state.difficulty.toUpperCase()} CHECKPOINTS</span><strong>{profile.username}: {view.sectionRemaining || (view.phase === 'waiting' ? total : 0)} checkpoints remaining</strong><p>{view.due > 0 ? `${view.due} due now across all sections. Clear each overdue checkpoint to unlock problems.` : view.phase === 'waiting' ? 'Checkpoints begin when an admin starts the game.' : `${view.completed} of ${view.sectionTotal} completed this section. Early drinks don’t clear future checkpoints.`}</p><div className="checkpoint-dots" aria-label={`${view.completed} completed out of ${total} checkpoints`}>{Array.from({ length: Math.min(total, 40) }, (_, i) => <span key={i} className={i < view.completed ? 'done' : i < view.completed + view.sectionDue ? 'due' : ''} />)}{total > 40 && <small>+{total - 40}</small>}</div></div>
    {view.due > 0 && <CheckpointActions />}
  </div>;
}

export function TimerBoard() {
  const { state, stateError, game, now, demo, profile, busy, mutate } = useGame();
  if (!game) return null;
  if (!state) return <div className="timer-panel panel"><p>{stateError || 'Synchronizing the game clock…'}</p></div>;
  const view = timerView(state, now);
  const title = view.phase === 'waiting' ? 'Waiting for the host' : view.phase === 'break' ? 'Take a breather' : view.phase === 'awaiting_start' ? 'Ready for the next round' : view.phase === 'finished' ? 'That’s a wrap' : view.phase === 'closed' ? 'Game closed' : `${state.difficulty} problems`;
  const nextDifficulty = difficulties[state.section] ?? 'hard';
  return <GlowCard className={`timer-panel timer-${view.phase}`}><div className="timer-header"><span className="eyebrow"><Timer size={16} /> THE GAME CLOCK</span><span className="pill">{demo ? 'PREVIEW · NOT STARTED' : view.phase.replaceAll('_', ' ').toUpperCase()}</span></div><div className="timer-layout"><div><h2>{title}</h2><div className="countdown" role="timer" aria-label={`${title}: ${formatTime(view.remaining)} remaining`}>{formatTime(view.remaining)}</div><p>{view.phase === 'waiting' ? 'All players start together when an admin presses Start easy.' : view.phase === 'break' ? `Next up: ${nextDifficulty}. The host starts it after the break.` : view.phase === 'awaiting_start' ? `Break complete. Waiting for an admin to start ${nextDifficulty}.` : view.phase === 'running' && view.nextAt ? `Next drink checkpoint in ${formatTime((Date.parse(view.nextAt) - now) / 1000)}` : view.phase === 'finished' ? 'All three sections are complete. Clear any remaining drink checkpoints.' : 'The host has closed this game.'}</p></div><div className="section-timeline">{state.sections.map((section) => <div className={`timeline-step ${section.position === state.section ? 'current' : ''} ${section.position < state.section ? 'past' : ''}`} key={section.position}><span>{section.position < state.section ? '✓' : section.position}</span><div><strong>{section.difficulty}</strong><small>{section.duration_seconds / 60} min · checkpoint every {section.interval_seconds / 60} min</small></div><span>{section.position < state.section ? 'LOCKED' : section.position === state.section && view.phase === 'running' ? 'LIVE' : 'LOCKED'}</span></div>)}</div></div><div className="timer-actions"><span><Clock3 size={14} /> {state.break_seconds / 60} min between sections · admin starts each round</span>{profile?.is_admin && view.canStart && !demo ? <button className="button" disabled={busy || Boolean(stateError)} onClick={() => void mutate('start_next_section', { p_game_id: game.id }, 'Game resumed! The section has started for everyone.')}><Play size={15} />Start {view.phase === 'waiting' ? 'easy' : nextDifficulty}</button> : <Link className="text-button lime" href={`/problems?game=${game.id}`}>Problem sets ↗</Link>}<div className="round-controls">{profile?.is_admin && !demo && view.phase === 'running' && <button className="button secondary" disabled={busy || Boolean(stateError)} onClick={() => void mutate('skip_round', { p_game_id: game.id, p_section: state.section }, state.section === 3 ? 'Final round ended.' : 'Round ended. Break started.')}><SkipForward size={15} />{state.section === 3 ? 'End final round' : 'Skip round'}</button>}{profile?.is_admin && !demo && view.phase === 'break' && <button className="button secondary" disabled={busy || Boolean(stateError)} onClick={() => void mutate('skip_break', { p_game_id: game.id, p_section: state.section }, 'Break skipped. Next round started.')}><SkipForward size={15} />Skip break &amp; start {nextDifficulty}</button>}</div></div>{stateError && <div className="alert error" role="alert">Clock synchronization failed: {stateError}. Problem access is paused until the connection recovers.</div>}<DrinkProgress /></GlowCard>;
}
