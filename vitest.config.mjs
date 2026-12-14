// @ts-check

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['plugins/**/*.test.mjs', 'scripts/**/*.test.mjs', 'src/**/*.test.mjs'],
		testTimeout: 30_000,
	},
});
