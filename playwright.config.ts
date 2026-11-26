import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: './test/e2e',
	fullyParallel: false,
	workers: 1,
	timeout: 45_000,
	expect: { timeout: 7_000 },
	reporter: [['list']],
	use: {
		baseURL: 'http://127.0.0.1:8788',
		channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge',
		headless: true,
		viewport: { width: 1280, height: 800 },
		reducedMotion: 'reduce',
		trace: 'retain-on-failure',
	},
	webServer: {
		command: 'npm run e2e:server',
		url: 'http://127.0.0.1:8788/v1/health',
		reuseExistingServer: false,
		timeout: 120_000,
	},
});
