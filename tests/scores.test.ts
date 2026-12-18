import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankPlayers, playerRank } from '../src/lib/scores.ts';
import type { Player } from '../src/lib/types.ts';

function player(id: string, username: string, problems: number, drinks: number): Player {
  return { user_id: id, game_id: 'one', problems, drinks, joined_at: '', profiles: { id, username, is_admin: false } };
}
const players = [player('a', 'alice', 5, 2), player('b', 'bob', 8, 1), player('c', 'charlie', 8, 4)];
test('coding and drink leaderboards use separate counters without mutating input', () => {
  assert.deepEqual(rankPlayers(players, 'problems').map((p) => p.user_id), ['b', 'c', 'a']);
  assert.deepEqual(rankPlayers(players, 'drinks').map((p) => p.user_id), ['c', 'a', 'b']);
  assert.equal(players[0].user_id, 'a');
});
test('tied scores receive the same competition rank', () => {
  assert.equal(playerRank(players, 'b', 'problems'), 1);
  assert.equal(playerRank(players, 'c', 'problems'), 1);
  assert.equal(playerRank(players, 'a', 'problems'), 3);
});
test('missing participants and empty games have no rank', () => {
  assert.equal(playerRank(players, 'missing', 'problems'), null);
  assert.equal(playerRank([], 'a', 'drinks'), null);
  assert.deepEqual(rankPlayers([], 'drinks'), []);
});
