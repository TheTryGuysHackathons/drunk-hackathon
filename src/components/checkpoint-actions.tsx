'use client';

import Link from 'next/link';
import { useGame } from './game-provider';
import { timerView } from '@/lib/timer';
import { checkpointArgs, oldestDueCheckpoint } from '@/lib/wheel';

export function CheckpointActions({ onChoice }: { onChoice?: () => void }) {
  const { game, state, now, busy, stateError, mutate, syncState } = useGame();
  const checkpoint = oldestDueCheckpoint(state, now);
  if (!game?.is_active || !checkpoint || state?.phase === 'closed') return null;
  return <div className="checkpoint-actions">
    <button className="button" disabled={busy || Boolean(stateError)} onClick={async () => {
      const logged = await mutate('log_checkpoint_drink', checkpointArgs(game.id, checkpoint), 'Drink logged. One checkpoint cleared.');
      if (!logged) await syncState();
      else if (state && timerView(state, now).due <= 1) onChoice?.();
    }}>{busy ? 'Logging…' : 'Log a drink'}</button>
    {state?.wheel_available && (stateError
      ? <button className="button secondary" disabled>Spin instead</button>
      : <Link className="button secondary" href={`/wheel?game=${game.id}&mode=checkpoint`} onClick={onChoice}>Spin instead</Link>)}
  </div>;
}
