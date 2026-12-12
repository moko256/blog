// @ts-check

import compress from '@playform/compress';
import mdx from '@astrojs/mdx';
import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { gfmAlerts } from './plugins/gfm-alerts/src/index.ts';

// https://astro.build/config
export default defineConfig({
	site: 'https://moko256.github.io',
	base: '/blog',
	markdown: {
		processor: satteri({
			mdastPlugins: [gfmAlerts()],
		}),
	},
	build: {
		// Leave CSS in files so scripts/purge-inline-css.mjs can purge each page
		// and inline the result before the Pages artifact is uploaded.
		inlineStylesheets: "never",
	},
	// Compress runs last so it minifies output from the other integrations.
	integrations: [
		mdx(),
		sitemap(),
		compress({
			SVG: {
				svgo: {
					plugins: [
						{
							name: 'preset-default',
							// inlineStyles writes fill onto the path, which beats the
							// prefers-color-scheme rule and leaves the favicon black in dark mode.
							params: { overrides: { inlineStyles: false } },
						},
					],
				},
			},
		}),
	],
});
