import type { GamePhase, GameState } from './types';

export const difficulties = ['easy', 'medium', 'hard'] as const;
export const defaultTimings = {
  easy_seconds: 7200, easy_interval_seconds: 1800,
  medium_seconds: 7200, medium_interval_seconds: 3600,
  hard_seconds: 3600, hard_interval_seconds: 3600, break_seconds: 900,
};

export function timerView(state: GameState, now: number) {
  const end = state.section_end_at ? Date.parse(state.section_end_at) : null;
  const breakEnd = state.break_end_at ? Date.parse(state.break_end_at) : null;
  let phase: GamePhase = state.phase;
  if (phase !== 'closed' && state.section_started_at && end !== null) {
    phase = now < end ? 'running' : state.section === 3 ? 'finished' : breakEnd !== null && now < breakEnd ? 'break' : 'awaiting_start';
  }
  const section = state.sections.find((s) => s.position === state.section);
  const target = phase === 'running' ? end : phase === 'break' ? breakEnd : null;
  const remaining = target === null ? phase === 'waiting' ? section?.duration_seconds ?? 0 : 0 : Math.max(0, Math.ceil((target - now) / 1000));
  const due = state.checkpoints.filter((c) => !c.satisfied && Date.parse(c.due_at) <= now).length;
  const sectionCheckpoints = state.checkpoints.filter((c) => c.section_position === state.section);
  const next = sectionCheckpoints.find((c) => Date.parse(c.due_at) > now);
  return {
    phase, remaining, due, nextAt: next?.due_at ?? null,
    sectionTotal: sectionCheckpoints.length,
    sectionRemaining: sectionCheckpoints.filter((c) => !c.satisfied).length,
    sectionDue: sectionCheckpoints.filter((c) => !c.satisfied && Date.parse(c.due_at) <= now).length,
    completed: sectionCheckpoints.filter((c) => c.satisfied).length,
    canStart: phase === 'waiting' || phase === 'awaiting_start',
    canAccess: phase === 'running' && due === 0,
  };
}

export function formatTime(seconds: number) {
  const value = Math.max(0, Math.ceil(seconds));
  return [Math.floor(value / 3600), Math.floor(value % 3600 / 60), value % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
