import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Requires a configured development app. All Auth/DB requests are mocked;
// these checks never create live accounts, award real points, or inspect secrets.
export default defineConfig({ ...base, testDir: './tests/game-browser', use: { ...base.use, trace: 'off' } });
