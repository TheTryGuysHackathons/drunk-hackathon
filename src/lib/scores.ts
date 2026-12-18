import type { Player, ScoreField } from './types';

export function rankPlayers(players: Player[], field: ScoreField) {
  return [...players].sort((a, b) => b[field] - a[field] || a.profiles.username.localeCompare(b.profiles.username));
}

export function playerRank(players: Player[], userId: string, field: ScoreField) {
  const player = players.find((p) => p.user_id === userId);
  return player ? 1 + players.filter((p) => p[field] > player[field]).length : null;
}
