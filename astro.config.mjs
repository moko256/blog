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
	markdown: {
		processor: satteri({
			mdastPlugins: [gfmAlerts()],
			features: {
				gfm: {
					footnotes: {
						backContent: '↩',
						backLabel: '参照{reference}に戻る',
						label: '脚注',
					},
				},
			},
		}),
	},
	build: {
		// Leave CSS in files so script/postprocess can purge each page
		// and inline the result before the Pages artifact is uploaded.
		inlineStylesheets: "never",
	},
	integrations: [mdx(), sitemap()],
});
