// @ts-check

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		include: ['plugins/**/*.test.mjs', 'script/**/*.test.ts', 'src/**/*.test.mjs'],
		testTimeout: 30_000,
	},
});
