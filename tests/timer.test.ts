import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTime, timerView } from '../src/lib/timer.ts';
import { parseProblemLines } from '../src/lib/problems.ts';
import type { GameState } from '../src/lib/types.ts';

const start = Date.parse('2026-12-18T18:00:00Z');
const iso = (seconds: number) => new Date(start + seconds * 1000).toISOString();
const state: GameState = {
  game_id: 'one', server_now: iso(0), phase: 'running', section: 1, difficulty: 'easy', break_seconds: 900,
  section_started_at: iso(0), section_end_at: iso(7200), break_end_at: iso(8100), next_checkpoint_at: iso(1800),
  drinks_due: 0, section_remaining: 4, section_total: 4,
  sections: [{ game_id: 'one', position: 1, difficulty: 'easy', duration_seconds: 7200, interval_seconds: 1800, started_at: iso(0) }],
  checkpoints: [1800, 3600, 5400, 7200].map((time, i) => ({ section_position: 1, checkpoint: i + 1, due_at: iso(time), satisfied: false })),
};
test('local clock locks at a checkpoint before the next server poll', () => {
  assert.equal(timerView(state, start + 1799000).canAccess, true);
  assert.equal(timerView(state, start + 1800000).due, 1);
  assert.equal(timerView(state, start + 1800000).canAccess, false);
  assert.equal(timerView(state, start + 1800000).sectionRemaining, 4);
});
test('section ends start a break and break expiry never auto-starts a section', () => {
  assert.equal(timerView(state, start + 7200000).phase, 'break');
  assert.equal(timerView(state, start + 7200000).remaining, 900);
  assert.equal(timerView(state, start + 8100000).phase, 'awaiting_start');
  assert.equal(timerView(state, start + 99999999).canAccess, false);
  assert.equal(timerView(state, start + 8100000).canStart, true);
});
test('final section finishes without another break and closed games remain closed', () => {
  assert.equal(timerView({ ...state, section: 3 }, start + 7200000).phase, 'finished');
  assert.equal(timerView({ ...state, phase: 'closed' }, start + 1000).canAccess, false);
});
test('formatting supports large hours and clamps elapsed timers at zero', () => {
  assert.equal(formatTime(7200), '02:00:00');
  assert.equal(formatTime(59.1), '00:01:00');
  assert.equal(formatTime(-10), '00:00:00');
});
test('bulk parser accepts more than 25 URLs and rejects unsafe hosts atomically', () => {
  assert.equal(parseProblemLines(Array.from({ length: 40 }, (_, i) => `Problem ${i} | https://leetcode.com/problems/problem-${i}/`).join('\n')).length, 40);
  assert.deepEqual(parseProblemLines('https://www.leetcode.com/problems/two-sum/?envId=foo'), [{ title: 'Two Sum', url: 'https://leetcode.com/problems/two-sum/' }]);
  assert.throws(() => parseProblemLines('Title | javascript:alert(1)'), /Line 1/);
  assert.throws(() => parseProblemLines('https://leetcode.com.evil.test/problems/foo/'), /Line 1/);
  assert.throws(() => parseProblemLines('https://leetcode.com/problems/foo/\nbad line'), /Line 2/);
  assert.throws(() => parseProblemLines(''), /at least one/);
});
