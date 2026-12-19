import { expect, test, type Page } from '@playwright/test';

const gameId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const problemId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

async function mockGame(page: Page, admin = false, waiting = false) {
  const started = new Date(Date.now() - 300000).toISOString();
  const game = { id: gameId, name: 'Test hackathon', description: '', is_active: true, created_at: started, break_seconds: 900 };
  const profile = { id: userId, username: 'test_player', is_admin: admin, leetcode_username: 'test_leetcode', leetcode_verified: true };
  const other = { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', username: 'friend', is_admin: false, leetcode_username: 'friend_leetcode', leetcode_verified: false };
  const players = [profile, other].map((p) => ({ game_id: gameId, user_id: p.id, drinks: 0, problems: 0, joined_at: started, profiles: p }));
  const problems = [{ id: problemId, game_id: gameId, difficulty: 'easy', title: 'Two Sum', url: 'https://leetcode.com/problems/two-sum/', created_at: started }];
  const solves: { problem_id: string }[] = [];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let verificationUnavailable = false;
  let section = 1;
  let phase = waiting ? 'waiting' : 'running';
  let sectionStart = waiting ? null : started;
  let end = waiting ? null : new Date(Date.parse(started) + 7200000).toISOString();
  let breakEnd = end ? new Date(Date.parse(end) + 900000).toISOString() : null;
  const sections = ['easy', 'medium', 'hard'].map((difficulty, i) => ({ game_id: gameId, position: i + 1, difficulty, duration_seconds: i === 2 ? 3600 : 7200, interval_seconds: i === 0 ? 1800 : 3600, started_at: i === 0 ? sectionStart : null }));
  const authUser = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'test@example.com', email_confirmed_at: started, created_at: started, app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [] };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600, aud: 'authenticated', role: 'authenticated' })}.test-signature`;
  const session = { access_token: token, refresh_token: 'test-refresh-token', token_type: 'bearer', expires_in: 3600, user: authUser };

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const respond = (json: unknown, status = 200) => route.fulfill({ json, status, headers });
    if (url.pathname.startsWith('/auth/v1/')) {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      if (url.pathname.endsWith('/user')) return respond(authUser);
      if (url.pathname.endsWith('/token') || url.pathname.endsWith('/signup')) {
        calls.push({ name: url.pathname.endsWith('/signup') ? 'signup' : 'signin', args: request.postDataJSON() });
        return respond(session);
      }
      return respond({});
    }
    if (url.pathname === '/api/leetcode/verify') {
      calls.push({ name: 'verify', args: request.postDataJSON() });
      if (verificationUnavailable) return respond({ status: 'unavailable', message: 'LeetCode verification is unavailable. Try again shortly or ask an admin.' }, 503);
      if (!solves.length) { solves.push({ problem_id: problemId }); players[0].problems++; }
      return respond({ status: 'verified', message: 'Solution verified. One problem added to your score.' });
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const name = url.pathname.split('/').at(-1)!;
      if (url.pathname.includes('/rpc/')) {
        const args = request.postDataJSON() ?? {};
        if (name !== 'get_game_state') calls.push({ name, args });
        if (name === 'get_game_state') return respond({ game_id: gameId, server_now: new Date().toISOString(), phase, section, difficulty: sections[section - 1].difficulty, break_seconds: 900,
          section_started_at: sectionStart, section_end_at: end, break_end_at: breakEnd, next_checkpoint_at: null,
          drinks_due: 0, section_remaining: 0, section_total: 0, sections, checkpoints: [] });
        if (name === 'confirm_leetcode_username') other.leetcode_verified = true;
        if (name === 'bulk_add_problems') for (const [i, row] of (args.p_problems as { title: string; url: string }[]).entries()) problems.push({ ...row, id: `new-${i}`, game_id: gameId, difficulty: args.p_difficulty, created_at: started });
        if (name === 'skip_round') { phase = 'break'; end = new Date().toISOString(); breakEnd = new Date(Date.now() + 900000).toISOString(); }
        if (name === 'skip_break') { section = 2; phase = 'running'; sectionStart = new Date().toISOString(); sections[1].started_at = sectionStart; end = new Date(Date.now() + 7200000).toISOString(); breakEnd = new Date(Date.parse(end) + 900000).toISOString(); }
        return respond(name === 'bulk_add_problems' ? 2 : null);
      }
      if (name === 'games') return respond([game]);
      if (name === 'profiles') return respond(profile);
      if (name === 'game_players') return respond(players);
      if (name === 'game_problems') return respond(problems);
      if (name === 'problem_solves') return respond(solves);
      return respond([]);
    }
    return route.continue();
  });
  async function signIn() {
    await page.goto('/login');
    await page.locator('input[name=email]').fill('test@example.com');
    await page.locator('input[name=password]').fill('test-password-123');
    await page.getByRole('button', { name: 'Let me in' }).click();
    await expect(page.locator('.topbar .user-chip')).toBeVisible();
  }
  return { calls, signIn, unavailable: () => { verificationUnavailable = true; } };
}

test('signup collects the LeetCode handle and top navigation preserves the selected game', async ({ page }) => {
  const fixture = await mockGame(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.locator('input[name=username]').fill('test_player');
  await page.locator('input[name=leetcode_username]').fill('test_leetcode');
  await page.locator('input[name=email]').fill('test@example.com');
  await page.locator('input[name=password]').fill('test-password-123');
  await page.getByRole('button', { name: 'Create my account' }).click();
  await expect(page.locator('.topbar .user-chip')).toBeVisible();
  expect((fixture.calls.find((call) => call.name === 'signup')!.args.data as { leetcode_username: string }).leetcode_username).toBe('test_leetcode');
  await page.getByRole('link', { name: 'Live scores', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/scoreboard\\?game=${gameId}`));
  await expect(page.getByRole('heading', { name: 'Scoreboard', exact: true })).toBeVisible();
  await page.locator('.topbar .user-chip').click();
  await expect(page).toHaveURL(new RegExp(`/me\\?game=${gameId}`));
  await expect(page.getByRole('link', { name: 'Game leaderboard' })).toHaveAttribute('href', `/scoreboard?game=${gameId}`);
});

test('a verified solve updates once', async ({ page }) => {
  const fixture = await mockGame(page);
  await fixture.signIn();
  await page.goto(`/problems?game=${gameId}`);
  await page.getByRole('button', { name: 'Verify solution' }).click();
  await expect(page.getByRole('button', { name: 'Verified ✓' })).toBeDisabled();
  expect(fixture.calls.filter((call) => call.name === 'verify')).toHaveLength(1);
});

test('the problem list stays in place while a background refresh is pending', async ({ page }) => {
  const fixture = await mockGame(page);
  await fixture.signIn();
  await page.clock.install();
  let holdPolling = false;
  let releasePoll = () => {};
  let notifyPoll = () => {};
  const refreshing = new Promise<void>((resolve) => { notifyPoll = resolve; });
  const gate = new Promise<void>((resolve) => { releasePoll = resolve; });
  await page.route('**/rest/v1/game_problems?*', async (route) => {
    if (holdPolling) {
      notifyPoll();
      await gate;
    }
    await route.fallback();
  });
  await page.goto(`/problems?game=${gameId}`);
  const list = page.locator('.problem-list');
  await expect(list.getByText('Two Sum')).toBeVisible();
  holdPolling = true;
  try {
    await page.clock.fastForward(10000);
    await refreshing;
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(list.getByText('Two Sum')).toBeVisible();
    await expect(page.getByText('Loading unlocked problems…')).toHaveCount(0);
    await expect(list.getByRole('button', { name: 'Verify solution' })).toBeEnabled();
  } finally {
    releasePoll();
  }
});

test('provider outages do not award credit', async ({ page }) => {
  const fixture = await mockGame(page); fixture.unavailable();
  await fixture.signIn();
  await page.goto(`/problems?game=${gameId}`);
  const list = page.locator('.problem-list');
  await expect(list).toBeVisible();
  const listPosition = () => list.evaluate((node) => node.getBoundingClientRect().top + window.scrollY);
  const before = await listPosition();
  await list.getByRole('button', { name: 'Verify solution' }).click();
  await expect(page.getByText('LeetCode verification is unavailable. Try again shortly or ask an admin.')).toBeVisible();
  expect(await listPosition()).toBeCloseTo(before, 0);
  await expect(page.getByRole('button', { name: 'Verify solution' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Verified ✓' })).toHaveCount(0);
});

test('admin settings support problem-file upload before the game starts', async ({ page }) => {
  const fixture = await mockGame(page, true, true);
  await fixture.signIn();
  await page.goto(`/admin?game=${gameId}`);
  await expect(page.getByRole('heading', { name: 'Before the first round' })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'problems.txt', mimeType: 'text/plain', buffer: Buffer.from('Valid Parentheses | https://leetcode.com/problems/valid-parentheses/\nhttps://leetcode.com/problems/palindrome-number/') });
  await page.getByRole('button', { name: 'Import 2 problems' }).click();
  await expect(page.locator('.problem-editor-row')).toHaveCount(3);
  expect(fixture.calls.some((call) => call.name === 'bulk_add_problems')).toBe(true);
  await page.locator('.problem-editor-row').first().locator('summary').click();
  await page.locator('.manual-solve-form select').first().selectOption(userId);
  await page.getByRole('button', { name: 'Award solved credit' }).first().click();
  await expect.poll(() => fixture.calls.some((call) => call.name === 'award_manual_solve' && call.args.p_user_id === userId && call.args.p_problem_id === problemId)).toBe(true);
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm handle' }).click();
  await expect(page.getByRole('button', { name: 'Confirm handle' })).toHaveCount(0);
});

test('admin can end a round into a break, then explicitly skip that break', async ({ page }) => {
  const fixture = await mockGame(page, true);
  await fixture.signIn();
  await page.goto(`/admin?game=${gameId}`);
  await page.getByRole('button', { name: 'Skip round', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Take a breather' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Got it', exact: true }).click();
  await page.getByRole('button', { name: 'Skip break & start medium' }).click();
  await expect(page.getByRole('heading', { name: 'medium problems', exact: true })).toBeVisible();
  expect(fixture.calls.find((call) => call.name === 'skip_round')?.args.p_section).toBe(1);
  expect(fixture.calls.find((call) => call.name === 'skip_break')?.args.p_section).toBe(1);
});

test('rules retain instructions with larger text and no horizontal overflow', async ({ page }) => {
  const fixture = await mockGame(page); await fixture.signIn();
  await page.goto(`/rules?game=${gameId}`);
  await expect(page.getByRole('heading', { name: 'Game rules' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Drink checkpoints' })).toBeVisible();
  expect(await page.locator('.rules-section li').first().evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(15);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
