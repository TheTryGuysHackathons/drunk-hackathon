'use client';

import { useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useGame } from './game-provider';
import { difficulties, timerView } from '@/lib/timer';

export function GameNotifications() {
  const { state, now, profile, game, players, demo, busy, mutate } = useGame();
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const [permission, setPermission] = useState<string>('default');
  const shown = useRef(new Set<string>());
  const joined = players.some((p) => p.user_id === profile?.id);
  useEffect(() => {
    if (!state || !game || !profile || (!joined && !profile.is_admin) || demo) return;
    const view = timerView(state, now);
    if (view.phase === 'waiting' || view.phase === 'closed') return;
    const lastDue = state.checkpoints.filter((c) => !c.satisfied && Date.parse(c.due_at) <= now).at(-1);
    const next = difficulties[state.section];
    const breakMinutes = (Date.parse(state.break_end_at ?? '') - Date.parse(state.section_end_at ?? '')) / 60000;
    const events: { key: string; text: string }[] = [];
    if (view.phase === 'break' || view.phase === 'awaiting_start' || view.phase === 'finished') events.push({ key: `end-${state.section}`, text: next ? `Section over! Finish another drink and switch to ${next} problems! You have ${breakMinutes} minutes of break.` : 'Section over! Finish another drink. All three sections are complete!' });
    if (view.phase === 'awaiting_start') events.push({ key: `ready-${state.section}`, text: `Game resumed! The break is over. Waiting for an admin to press Start ${next}; problems remain locked until then.` });
    if (view.phase === 'running' && state.section > 1) events.push({ key: `start-${state.section}`, text: `Game resumed! ${state.difficulty[0].toUpperCase() + state.difficulty.slice(1)} problems are now the active set.` });
    if (lastDue && view.phase === 'running') events.push({ key: `drink-${lastDue.section_position}-${lastDue.checkpoint}`, text: "Time's up, you must finish a drink." });
    const unseen = events.filter((event) => {
      const key = `git-tipsy:${game.id}:${profile.id}:${event.key}`;
      if (shown.current.has(key)) return false;
      try { return localStorage.getItem(key) !== 'shown'; } catch { return true; }
    });
    if (unseen.length === 0) return;
    const text = unseen.map((event) => event.text).join('\n\n');
    const timer = window.setTimeout(() => {
      for (const event of unseen) {
        const key = `git-tipsy:${game.id}:${profile.id}:${event.key}`;
        shown.current.add(key); try { localStorage.setItem(key, 'shown'); } catch { /* In-memory deduplication remains available. */ }
      }
      setMessage(text);
      if (!dialog.current?.open) dialog.current?.showModal();
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('git tipsy — game update', { body: text, tag: `git-tipsy-${game.id}` }); } catch { /* Native dialog works on browsers without desktop notifications. */ }
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [state, now, profile, game, joined, demo]);

  const due = state ? timerView(state, now).due : 0;
  return <><dialog ref={dialog} className="game-dialog" aria-labelledby="game-notification-title"><button className="dialog-close icon-button" aria-label="Dismiss game notification" onClick={() => dialog.current?.close()}><X size={18} /></button><Bell size={29} className="lime" /><h2 id="game-notification-title">A checkpoint for the night</h2><p className="notification-text">{message}</p>{due > 0 && game && <><p>{due} drink checkpoint{due === 1 ? '' : 's'} due. Problems stay locked until cleared.</p><button className="button full" disabled={busy} onClick={async () => { const ok = await mutate('increment_drinks', { p_game_id: game.id }, 'Drink logged.'); if (ok && due <= 1) dialog.current?.close(); }}>{busy ? 'Logging…' : 'Log a drink'}</button></>}<button className="text-button notification-dismiss" onClick={() => dialog.current?.close()}>Got it</button></dialog>{profile && (joined || profile.is_admin) && !demo && <button className="notification-toggle" onClick={async () => { if (!('Notification' in window)) { setPermission('unsupported'); return; } try { setPermission(await Notification.requestPermission()); } catch { setPermission('unsupported'); } }}><Bell size={13} />{permission === 'granted' ? 'Desktop alerts enabled' : permission === 'denied' ? 'Desktop alerts blocked; in-app alerts active' : permission === 'unsupported' ? 'In-app alerts active' : 'Enable desktop alerts'}</button>}</>;
}
