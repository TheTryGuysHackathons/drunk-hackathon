'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient, isConfigured } from '@/lib/supabase/client';
import { demoGames, demoPlayers, demoState } from '@/lib/demo';
import type { Game, GameState, Player, Profile } from '@/lib/types';

type GameContextType = {
  games: Game[]; game: Game | null; players: Player[]; profile: Profile | null;
  loading: boolean; error: string | null; notice: string | null; demo: boolean;
  client: SupabaseClient | null; selectGame: (id: string) => void;
  mutate: (name: string, args: Record<string, unknown>, success: string) => Promise<boolean>;
  busy: boolean; refresh: () => Promise<void>;
  state: GameState | null; now: number; syncState: () => Promise<void>; stateError: string | null;
};
const GameContext = createContext<GameContextType | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const params = useSearchParams();
  const requestedGame = params.get('game');
  const demo = !isConfigured;
  const client = useMemo(() => isConfigured ? createClient() : null, []);
  const [games, setGames] = useState<Game[]>(demo ? demoGames : []);
  const [selectedId, setSelectedId] = useState(requestedGame ?? '');
  const [players, setPlayers] = useState<Player[]>(demo ? demoPlayers : []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(!demo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [runtime, setRuntime] = useState<GameState | null>(null);
  const [runtimeOwner, setRuntimeOwner] = useState<string | null>(null);
  const [clock, setClock] = useState(0);
  const [offset, setOffset] = useState(0);
  const [stateError, setStateError] = useState<string | null>(null);
  const game = games.find((g) => g.id === (requestedGame || selectedId)) ?? games.find((g) => g.is_active) ?? games[0] ?? null;
  const gameId = game?.id;
  const profileId = profile?.id ?? null;
  const syncState = useCallback(async () => {
    if (!gameId) return;
    if (!client) { setRuntime(demoState(gameId)); setRuntimeOwner(profileId); return; }
    const before = Date.now();
    const { data, error } = await client.rpc('get_game_state', { p_game_id: gameId });
    if (error) { setStateError(error.message); return; }
    const snapshot = data as GameState;
    setOffset(Date.parse(snapshot.server_now) - (before + Date.now()) / 2);
    setClock(Date.now()); setRuntime(snapshot); setRuntimeOwner(profileId); setStateError(null);
  }, [client, gameId, profileId]);

  const refresh = useCallback(async () => {
    if (!client) return;
    try {
      const [{ data: gameData, error: gameError }, { data: { user }, error: authError }] = await Promise.all([
        client.from('games').select('*').order('created_at', { ascending: false }), client.auth.getUser(),
      ]);
      if (gameError) throw gameError;
      if (authError && authError.name !== 'AuthSessionMissingError') throw authError;
      setGames(gameData ?? []);
      if (user) {
        const { data, error } = await client.from('profiles').select('*').eq('id', user.id).single();
        if (error) throw error;
        setProfile(data);
      } else setProfile(null);
      setError(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load games. Check your Supabase configuration.'); }
    finally { setLoading(false); }
  }, [client]);

  const loadPlayers = useCallback(async () => {
    if (!client || !game) { setPlayers(demo && game?.id === 'demo' ? demoPlayers : []); return; }
    const { data, error } = await client.from('game_players').select('*, profiles!inner(id, username, is_admin, leetcode_username, leetcode_verified)').eq('game_id', game.id);
    if (error) { setError(error.message); return; }
    setPlayers((data ?? []) as unknown as Player[]);
  }, [client, game, demo]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!client) return;
    const { data: { subscription } } = client.auth.onAuthStateChange(() => { window.setTimeout(() => { void refresh(); }, 0); });
    return () => subscription.unsubscribe();
  }, [client, refresh]);
  useEffect(() => {
    const initial = window.setTimeout(() => { void loadPlayers(); }, 0);
    const timer = window.setInterval(() => { if (!document.hidden) void loadPlayers(); }, 5000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, [loadPlayers]);
  useEffect(() => {
    const poll = () => { void syncState(); };
    const initial = window.setTimeout(poll, 0);
    const timer = window.setInterval(() => { if (!document.hidden) poll(); }, 3000);
    const tick = window.setInterval(() => setClock(Date.now()), 250);
    const visible = () => { if (!document.hidden) poll(); };
    window.addEventListener('focus', poll);
    document.addEventListener('visibilitychange', visible);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); window.clearInterval(tick); window.removeEventListener('focus', poll); document.removeEventListener('visibilitychange', visible); };
  }, [syncState]);

  async function mutate(name: string, args: Record<string, unknown>, success: string) {
    if (!client || busy) return false;
    setBusy(true); setError(null); setNotice(null);
    try {
      const { data, error } = await client.rpc(name, args);
      if (error) throw error;
      await refresh();
      if (name === 'create_game' && typeof data === 'string') {
        setSelectedId(data); window.history.replaceState(null, '', `${window.location.pathname}?game=${data}`);
      }
      await loadPlayers(); await syncState(); setNotice(success); return true;
    } catch (e) { setError(e && typeof e === 'object' && 'message' in e ? String(e.message) : 'That update failed. Please try again.'); return false; }
    finally { setBusy(false); }
  }

  return <GameContext.Provider value={{ games, game, players: players.filter((p) => p.game_id === game?.id), profile, loading, error, notice, demo, client, selectGame: setSelectedId, mutate, busy, refresh, state: runtime?.game_id === gameId && runtimeOwner === profileId ? runtime : null, now: clock + offset, syncState, stateError }}>{children}</GameContext.Provider>;
}

export function useGame() {
  const context = useContext(GameContext);
  if (!context) throw new Error('useGame must be used inside GameProvider');
  return context;
}
