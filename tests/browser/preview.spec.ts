import { expect, test } from '@playwright/test';

test('preview leaderboards render without horizontal overflow or browser errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Friday Night Hack', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The code club' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The sip squad' })).toBeVisible();
  await expect(page.getByText('You’re exploring a preview.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('game selection persists through personal navigation and refresh', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Select game' }).selectOption('demo-2');
  await expect(page).toHaveURL(/game=demo-2/);
  await expect(page.getByText('The podium is open.')).toHaveCount(2);
  await page.getByRole('link', { name: 'My dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/me\?game=demo-2/);
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Select game' })).toHaveValue('demo-2');
  await expect(page.getByRole('link', { name: 'Connect Supabase' })).toBeVisible();
});

test('setup and unauthorized admin pages are usable', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Let’s connect the party.' })).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'For the hosts.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create game' })).toHaveCount(0);
});

test('large home timer is above the leaderboards with all three sections', async ({ page }) => {
  await page.goto('/');
  const timer = page.getByRole('timer');
  await expect(timer).toHaveText('02:00:00');
  await expect(page.getByRole('heading', { name: 'Waiting for the host' })).toBeVisible();
  await expect(page.getByText('120 min · checkpoint every 30 min')).toBeVisible();
  await expect(page.getByText('120 min · checkpoint every 60 min')).toBeVisible();
  await expect(page.getByText('60 min · checkpoint every 60 min')).toBeVisible();
  const clockBox = await timer.boundingBox();
  const leaderboardBox = await page.getByRole('heading', { name: 'The code club' }).boundingBox();
  expect(clockBox!.y).toBeLessThan(leaderboardBox!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('problem room hides all problem links until the game unlocks', async ({ page }) => {
  await page.goto('/problems?game=demo');
  await expect(page.getByRole('heading', { name: 'Problems are locked' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open problem' })).toHaveCount(0);
  await expect(page.locator('.problem-stage-tabs .unlocked')).toHaveCount(0);
  await expect(page.getByText('LOCKED', { exact: true })).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
