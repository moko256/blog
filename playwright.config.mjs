// @ts-check

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './e2e',
	use: {
		baseURL: 'http://127.0.0.1:4321',
	},
	webServer: {
		command: 'pnpm exec astro dev --host 127.0.0.1 --port 4321',
		url: 'http://127.0.0.1:4321/blog/',
		reuseExistingServer: true,
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] },
		},
	],
});
