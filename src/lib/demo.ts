import type { Game, GameState, Player } from './types';
export const demoGames: Game[] = [
  { id: 'demo', name: 'Friday Night Hack', description: 'Good code. Great company. Questionable variable names.', is_active: true, created_at: '2026-12-18T18:00:00Z' },
  { id: 'demo-2', name: 'The After Hours', description: 'One more problem before we call it a night.', is_active: true, created_at: '2026-12-18T19:00:00Z' },
];
const names = ['null_pointer', 'git_tipsy', 'sudo_sip', 'brew.js', '404_sober', 'bug_hunter'];
export const demoPlayers: Player[] = names.map((username, i) => ({
  game_id: 'demo', user_id: `player-${i}`, drinks: [4, 6, 3, 5, 2, 3][i], problems: [7, 5, 8, 4, 6, 3][i],
  joined_at: '2026-12-18T18:00:00Z', profiles: { id: `player-${i}`, username: username.replace('.', '_'), is_admin: false },
}));

export function demoState(gameId: string): GameState {
  return {
    game_id: gameId, server_now: new Date().toISOString(), phase: 'waiting', section: 1, difficulty: 'easy', break_seconds: 900,
    section_started_at: null, section_end_at: null, break_end_at: null, next_checkpoint_at: null,
    drinks_due: 0, section_remaining: 0, section_total: 0, checkpoints: [],
    sections: [
      { game_id: gameId, position: 1, difficulty: 'easy', duration_seconds: 7200, interval_seconds: 1800, started_at: null },
      { game_id: gameId, position: 2, difficulty: 'medium', duration_seconds: 7200, interval_seconds: 3600, started_at: null },
      { game_id: gameId, position: 3, difficulty: 'hard', duration_seconds: 3600, interval_seconds: 3600, started_at: null },
    ],
  };
}
