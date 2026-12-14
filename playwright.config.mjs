// @ts-check

import { defineConfig, devices } from '@playwright/test';

const port = 4323;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
	testDir: './e2e',
	use: {
		baseURL,
	},
	webServer: {
		command: `pnpm build && pnpm exec astro preview --ignore-lock --host 127.0.0.1 --port ${port}`,
		url: `${baseURL}/blog/`,
		reuseExistingServer: false,
		timeout: 120_000,
		env: {
			BLOG_DEV_PREVIEW: '1',
		},
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] },
		},
	],
});
