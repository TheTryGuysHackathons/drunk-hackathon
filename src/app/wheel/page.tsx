'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { useGame } from '@/components/game-provider';
import { checkpointArgs, oldestDueCheckpoint, wheelRotation } from '@/lib/wheel';
import type { Checkpoint, GameWheel, WheelAssignment, WheelEntry } from '@/lib/types';

const colors = ['#b9ee60', '#b6a0ef', '#f1bc6d', '#86d3bd', '#eb9caf', '#adc8ff'];
const spinDuration = 2600;

function sliceColor(index: number, length: number) {
  return colors[(index === length - 1 && index > 0 && index % colors.length === 0 ? 1 : index) % colors.length];
}

function WheelFace({ entries, rotation }: { entries: WheelEntry[]; rotation: number }) {
  const step = 360 / entries.length;
  const gradient = entries.map((_, index) =>
    sliceColor(index, entries.length) + ' ' + step * index + 'deg ' + step * (index + 1) + 'deg');
  return <div className="wheel-layout">
    <div className="wheel-face" aria-hidden="true">
      <div className="wheel-pointer" />
      <div className="wheel-disk" style={{
        background: entries.length === 1 ? colors[0] : 'conic-gradient(' + gradient.join(',') + ')',
        transform: 'rotate(' + rotation + 'deg)',
        transitionDuration: spinDuration + 'ms',
      }}>
        {entries.map((entry, index) => {
          const angle = (index + 0.5) * step * Math.PI / 180;
          const degrees = (index + 0.5) * step;
          const showText = entries.length <= 24;
          return <span className="wheel-slice-label" key={entry.id} style={{
            left: 50 + 30 * Math.sin(angle) + '%',
            top: 50 - 30 * Math.cos(angle) + '%',
            transform: `translate(-50%, -50%) rotate(${degrees > 90 && degrees < 270 ? degrees + 90 : degrees - 90}deg)`,
            fontSize: entries.length > 16 ? '9px' : '11px',
          }} title={entry.label}>{index + 1}{showText && <> · {entry.label}</>}</span>;
        })}
        <div className="wheel-hub"><Disc3 size={26} /></div>
      </div>
    </div>
    <ol className="wheel-legend" role="list" aria-label="Wheel entries">
      {entries.map((entry, index) => <li key={entry.id}>
        <span aria-hidden="true" style={{ background: sliceColor(index, entries.length) }}>{index + 1}</span>
        {entry.label}
      </li>)}
    </ol>
  </div>;
}

function WheelPanel({ gameId, checkpoint }: { gameId: string; checkpoint?: Checkpoint }) {
  const { client, busy, mutate, syncState, stateError } = useGame();
  const [wheel, setWheel] = useState<GameWheel | null>(null);
  const [draw, setDraw] = useState<WheelEntry | null>(null);
  const [result, setResult] = useState<WheelEntry | null>(null);
  const [rotation, setRotation] = useState(0);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!client) return;
    const request = client.rpc('get_game_wheel', { p_game_id: gameId });
    const { data, error } = await (signal ? request.abortSignal(signal) : request);
    if (signal?.aborted) return;
    if (error) setError(error.message);
    else { setWheel(data as GameWheel); setError(''); }
  }, [client, gameId]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void load(controller.signal); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load]);

  useEffect(() => {
    if (!draw) return;
    const timer = window.setTimeout(() => {
      setResult(draw);
      setDraw(null);
    }, spinDuration);
    return () => window.clearTimeout(timer);
  }, [draw]);

  const assignment = checkpoint && wheel?.pending?.section_position === checkpoint.section_position
    && wheel.pending.checkpoint === checkpoint.checkpoint ? wheel.pending : null;
  const activeSpin = requesting || Boolean(draw);

  function animate(entries: WheelEntry[], winner: WheelEntry) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setResult(winner);
    } else {
      setDraw(winner);
    }
    const index = entries.findIndex((entry) => entry.id === winner.id);
    setRotation((angle) => wheelRotation(angle, index, entries.length));
  }

  async function spin() {
    if (!client || !wheel || activeSpin || busy || assignment) return;
    setRequesting(true);
    setError('');
    setResult(null);
    try {
      if (checkpoint) {
        const { data, error } = await client.rpc('spin_checkpoint_wheel', checkpointArgs(gameId, checkpoint));
        if (error) throw error;
        const response = data as { entries: WheelEntry[] | null; assignment: WheelAssignment };
        setWheel({ entries: response.entries ?? wheel.entries, pending: response.assignment });
        if (response.entries) animate(response.entries, response.assignment);
      } else {
        const { data, error } = await client.rpc('get_game_wheel', { p_game_id: gameId });
        if (error) throw error;
        const latest = data as GameWheel;
        setWheel(latest);
        if (latest.entries.length) animate(latest.entries, latest.entries[Math.floor(Math.random() * latest.entries.length)]);
      }
    } catch (error) {
      setError(error && typeof error === 'object' && 'message' in error ? String(error.message) : 'The wheel could not spin. Try again.');
      if (checkpoint) await syncState();
    } finally {
      setRequesting(false);
    }
  }

  const entries = wheel?.entries ?? [];
  const revealed = draw ? null : result ?? assignment;
  return <section className="panel wheel-panel" aria-label={checkpoint ? 'Checkpoint wheel' : 'Casual wheel'}>
    {checkpoint && stateError && <p className="alert error" role="alert">{stateError}</p>}
    {error && <p className="alert error" role="alert">{error}</p>}
    {!wheel ? error ? <button className="button secondary" onClick={() => void load()}>Retry loading wheel</button> : <p>Loading wheel…</p>
      : entries.length > 0 && (!assignment || draw || result) ? <WheelFace entries={entries} rotation={rotation} />
      : !assignment && <><p>The host hasn’t added wheel entries yet.</p>
        <button className="button secondary" onClick={() => void load()}>Refresh entries</button></>}
    <div className="wheel-controls">
      <div role="status" className="wheel-result">
        {activeSpin ? <p>Spinning…</p> : revealed && <p><strong>{revealed.label}</strong></p>}
      </div>
      {assignment && !activeSpin && <button className="button" disabled={busy || Boolean(stateError)} onClick={async () => {
        if (!await mutate('complete_wheel_checkpoint', checkpointArgs(gameId, assignment), 'Checkpoint cleared.')) await syncState();
      }}>Completed</button>}
      {!assignment && entries.length > 0 && <button className="button" disabled={activeSpin || busy || (Boolean(checkpoint) && Boolean(stateError))}
        onClick={() => void spin()}>{activeSpin ? 'Spinning…' : 'Spin the wheel'}</button>}
    </div>
  </section>;
}

export default function WheelPage() {
  const mode = useSearchParams().get('mode');
  const { game, profile, players, state, now, loading, demo, stateError } = useGame();
  const checkpointMode = mode === 'checkpoint';
  const checkpoint = checkpointMode ? oldestDueCheckpoint(state, now) : undefined;
  const joined = players.some((player) => player.user_id === profile?.id);
  const query = game ? '?game=' + game.id : '';
  return <>
    <h1 className="page-heading">{checkpointMode ? 'Checkpoint wheel' : 'Punishment wheel'}<span className="lime">.</span></h1>
    <p className="page-description">{checkpointMode ? 'Spin for an alternative challenge, then mark it completed.' : 'Spin for fun whenever you like.'}</p>
    {checkpointMode && <div className="wheel-nav">
      <Link className="text-button lime" href={'/problems' + query}>Back to problems</Link>
      <Link className="text-button lime" href={'/wheel' + query}>Casual wheel</Link>
    </div>}
    {!profile || demo ? <div className="empty-state panel">
      <p>{loading ? 'Loading your game…' : 'Sign in and join a game to use its wheel.'}</p>
      {!loading && <Link className="button secondary" href="/login">Sign in</Link>}
    </div> : !game?.is_active || !joined ? <div className="empty-state panel">
      <p>{game?.is_active ? 'Join this game from the overview to use its wheel.' : 'Select an active game to use its wheel.'}</p>
      <Link className="button secondary" href={'/' + query}>Game overview</Link>
    </div> : checkpointMode && !checkpoint ? <div className="empty-state panel">
      <p>{stateError || (state ? 'No checkpoint is due.' : 'Synchronizing checkpoints…')}</p>
    </div> : <WheelPanel key={[game.id, profile.id, mode, checkpoint?.section_position, checkpoint?.checkpoint].join(':')}
      gameId={game.id} checkpoint={checkpoint} />}
  </>;
}
