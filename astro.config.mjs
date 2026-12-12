// @ts-check

import mdx from '@astrojs/mdx';
import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { gfmAlerts } from './plugins/gfm-alerts/src/index.ts';

// https://astro.build/config
export default defineConfig({
	site: 'https://moko256.github.io',
	base: '/blog',
	integrations: [mdx(), sitemap()],
	markdown: {
		processor: satteri({
			mdastPlugins: [gfmAlerts()],
		}),
	},
	build: {
		inlineStylesheets: "always",
	},
});
