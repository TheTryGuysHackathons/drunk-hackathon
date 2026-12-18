import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchingSubmission, parseAcceptedSubmissions, validLeetcodeUsername } from '../src/lib/leetcode.ts';

const window = { slug: 'two-sum', section_start: '2026-12-18T18:00:00Z', section_end: '2026-12-18T20:00:00Z', checked_at: '2026-12-18T19:00:00Z' };
test('accepted feed parsing requires concrete provider evidence', () => {
  assert.deepEqual(parseAcceptedSubmissions({ acSubmission: [{ id: '123', titleSlug: 'two-sum', timestamp: '1797618600', statusDisplay: 'Accepted' }] })[0].id, '123');
  for (const value of [null, {}, { error: 'rate limited' }, { acSubmission: [{ id: 'bad' }] }, { acSubmission: [{ id: '1', titleSlug: 'two-sum', timestamp: 1797618600, statusDisplay: 'Wrong Answer' }] }]) assert.throws(() => parseAcceptedSubmissions(value));
  assert.deepEqual(parseAcceptedSubmissions({ acSubmission: [] }), []);
});
test('verification matches exact slug and time window, including excluding future results', () => {
  const row = (id: string, slug: string, submittedAt: string) => ({ id, slug, submittedAt });
  const good = row('1', 'two-sum', '2026-12-18T18:30:00Z');
  assert.equal(matchingSubmission([good], window), good);
  for (const candidate of [row('2', 'three-sum', good.submittedAt), row('3', 'two-sum', '2026-12-18T17:59:59Z'), row('4', 'two-sum', window.section_end), row('5', 'two-sum', '2026-12-18T19:01:00Z')]) assert.equal(matchingSubmission([candidate], window), null);
  assert.equal(matchingSubmission([good], { ...window, section_start: 'invalid' }), null);
});
test('handles cannot inject URLs or arbitrary upstream paths', () => {
  for (const handle of ['player', 'player_1', 'some-user']) assert(validLeetcodeUsername(handle));
  for (const handle of ['', '../admin', 'https://evil.test', 'player name', 'a'.repeat(41)]) assert(!validLeetcodeUsername(handle));
});
