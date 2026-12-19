import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchingSubmission, parseAcceptedSubmissions, validLeetcodeUsername } from '../src/lib/leetcode.ts';
import { fetchAcceptedSubmissions } from '../src/lib/leetcode-provider.ts';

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

const accepted = { id: '123', titleSlug: 'two-sum', timestamp: '1797618600' };

test('direct lookup sends a fixed accepted-only query and returns parsed evidence', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { recentAcSubmissionList: [accepted] } }));
  const submissions = await fetchAcceptedSubmissions('player');
  assert.deepEqual(submissions, parseAcceptedSubmissions({ acSubmission: [accepted] }));
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments as Parameters<typeof globalThis.fetch>;
  assert.equal(url, 'https://leetcode.com/graphql/');
  assert.equal(options?.method, 'POST');
  assert.equal(options?.redirect, 'error');
  const body = JSON.parse(String(options?.body));
  assert.deepEqual(body.variables, { username: 'player', limit: 20 });
  assert.match(body.query, /recentAcSubmissionList/);
});

test('a valid empty or nonmatching feed does not trigger the fallback', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: { recentAcSubmissionList: [] } }));
  assert.deepEqual(await fetchAcceptedSubmissions('player'), []);
  fetch.mock.mockImplementation(async () =>
    Response.json({ data: { recentAcSubmissionList: [{ ...accepted, titleSlug: 'three-sum' }] } }));
  assert.equal(matchingSubmission((await fetchAcceptedSubmissions('player'))!, window), null);
  assert.equal(fetch.mock.callCount(), 2);
});

test('a GraphQL error or HTTP failure falls back once and unusable feeds award no evidence', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ acSubmission: [{ ...accepted, statusDisplay: 'Wrong Answer' }] }));
  fetch.mock.mockImplementationOnce(async () =>
    Response.json({ errors: [{ message: 'upstream details' }], data: { recentAcSubmissionList: [accepted] } }));
  fetch.mock.mockImplementationOnce(async () => Response.json({ acSubmission: [accepted] }), 1);
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }), 2);

  assert.deepEqual(await fetchAcceptedSubmissions('player'), parseAcceptedSubmissions({ acSubmission: [accepted] }));
  assert.equal(await fetchAcceptedSubmissions('player'), null);
  assert.equal(fetch.mock.callCount(), 4);
  assert.equal(fetch.mock.calls[1].arguments[0], 'https://alfa-leetcode-api.onrender.com/player/acSubmission?limit=20');
  assert.equal(warn.mock.callCount(), 3);
  assert.doesNotMatch(JSON.stringify(warn.mock.calls.map(({ arguments: args }) => args)), /upstream details|player/);
});

test('the direct timeout leaves the shared deadline for the fallback', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const deadline = new AbortController();
  const direct = new AbortController();
  const timeout = t.mock.method(AbortSignal, 'timeout', (ms: number) => ms === 15000 ? deadline.signal : direct.signal);
  const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    if (options.signal === deadline.signal) {
      deadline.abort();
      options.signal.throwIfAborted();
    }
    direct.abort();
    options.signal!.throwIfAborted();
    throw new Error('Expected an aborted request.');
  });
  assert.equal(await fetchAcceptedSubmissions('player'), null);
  assert.deepEqual(timeout.mock.calls.map(({ arguments: args }) => args[0]), [15000, 5000]);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(fetch.mock.calls[1].arguments[1]?.signal, deadline.signal);
});
