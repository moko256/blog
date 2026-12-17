import assert from 'node:assert/strict';
import { test } from 'vitest';
import { formatIsoDate, markdownPublicHref, renderLlmsTxt, sourceExtension } from './llms.ts';

test('markdown pages link to their source extension', () => {
	assert.equal(sourceExtension('blog/261212-1-init.md'), '.md');
	assert.equal(sourceExtension('blog/261213-1-pi-d.mdx'), '.mdx');
	assert.equal(sourceExtension(undefined), null);
	assert.equal(markdownPublicHref('261212-1-init', 'blog/261212-1-init.md'), '261212-1-init.md');
	assert.equal(markdownPublicHref('261213-1-pi-d', 'blog/261213-1-pi-d.mdx'), '261213-1-pi-d.mdx');
	assert.equal(markdownPublicHref('dev/03-using-mdx', 'blog/dev/03-using-mdx.mdx'), 'dev/03-using-mdx.mdx');
	assert.equal(markdownPublicHref('made-up', undefined), 'made-up/');
});

test('dates use the UTC calendar day', () => {
	assert.equal(formatIsoDate(new Date('2026-12-13T00:00:00.000Z')), '2026-12-13');
	assert.equal(formatIsoDate(new Date('2022-07-08T00:00:00.000Z')), '2022-07-08');
});

test('llms.txt keeps the spec summary and nests description and date', () => {
	const text = renderLlmsTxt({
		title: "moko256's blog",
		description: '日記を兼ねた備忘録。技術系の話が多くなる予定。',
		baseUrl: 'https://moko256.github.io/blog',
		pages: [
			{
				title: "moko256's blog",
				href: './',
				description: '日記を兼ねた備忘録。技術系の話が多くなる予定。',
			},
			{
				title: '速度型PI-D',
				href: '261213-1-pi-d.mdx',
				description: '速度型 + 微分先行型PID制御をStormworksに導入してみる',
				pubDate: new Date('2026-12-13T00:00:00.000Z'),
			},
			{
				title: 'A [bracket] title',
				href: '261212-1-init.md',
				description: 'Astroでブログを作ることにした',
				pubDate: new Date('2026-12-12T00:00:00.000Z'),
			},
			{ title: '404 Not Found', href: '404.html' },
		],
	});
	assert.equal(
		text,
		`# moko256's blog

> 日記を兼ねた備忘録。技術系の話が多くなる予定。

Base URL: https://moko256.github.io/blog/

日記を兼ねた備忘録。技術系の話が多くなる予定。

## ページ

- [moko256's blog](./)
  - 日記を兼ねた備忘録。技術系の話が多くなる予定。
- [速度型PI-D](261213-1-pi-d.mdx)
  - 速度型 + 微分先行型PID制御をStormworksに導入してみる
  - 2026-12-13
- [A \\[bracket\\] title](261212-1-init.md)
  - Astroでブログを作ることにした
  - 2026-12-12
- [404 Not Found](404.html)
`,
	);
});
