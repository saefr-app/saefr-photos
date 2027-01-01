import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.SAEFR_E2E_BASE_URL ?? 'http://127.0.0.1:5173';

/**
 * Chromium core-flow E2E for 0.1.1. The harness owns a disposable PostgreSQL
 * 18 container, a temporary storage root and a built web app served by Vite
 * preview; configurations for Firefox/WebKit and accessibility (axe) checks
 * are deferred to beta.
 */
export default defineConfig({
	testDir: './e2e',
	outputDir: './test-results',
	fullyParallel: false,
	workers: 1,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 1 : 0,
	timeout: 60_000,
	expect: { timeout: 15_000 },
	reporter: [
		['list'],
		['html', { open: 'never', outputFolder: 'playwright-report' }]
	],
	use: {
		baseURL,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		video: 'off'
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] }
		}
		// Beta: cross-browser coverage (uncomment once browser installs and CI
		// shards are budgeted):
		// { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		// { name: 'webkit', use: { ...devices['Desktop Safari'] } }
		// Later: accessibility scans with @axe-core/playwright per core screen.
	]
});
