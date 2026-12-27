import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { llmsHref, renderLlmsTxt, sourceExtension } from './llms.ts';
import { formatFrontmatterDate, parseFrontmatter, sourceToMarkdown } from './post-markdown.ts';

test('every markdown source is linked as .md', () => {
	assert.equal(sourceExtension('blog/261212-1-init.md'), '.md');
	assert.equal(sourceExtension('blog/261213-1-pi-d.mdx'), '.mdx');
	assert.equal(llmsHref('261212-1-init', 'blog/261212-1-init.md', true), '261212-1-init.md');
	assert.equal(llmsHref('261213-1-pi-d', 'blog/261213-1-pi-d.mdx', true), '261213-1-pi-d.md');
	assert.equal(llmsHref('dev/03-using-mdx', 'blog/dev/03-using-mdx.mdx', true), 'dev/03-using-mdx.md');
	assert.equal(llmsHref('broken', 'blog/broken.mdx', false), 'broken/');
	assert.equal(llmsHref('home', undefined, false), null);
	assert.equal(llmsHref('404', 'src/pages/404.astro', false), null);
});

test('frontmatter dates become yyyy-MM-dd', () => {
	assert.equal(formatFrontmatterDate('2026-12-13'), '2026-12-13');
	assert.equal(formatFrontmatterDate('Jul 08 2022'), '2022-07-08');
	assert.equal(formatFrontmatterDate('Jun 19 2024'), '2024-06-19');
});

test('llms.txt lists posts and falls back to HTML only when .md failed', () => {
	const text = renderLlmsTxt({
		title: "moko256's blog",
		description: '日記を兼ねた備忘録。技術系の話が多くなる予定。',
		posts: [
			{
				title: '速度型PI-D',
				href: '261213-1-pi-d.md',
				note: '速度型 + 微分先行型PID制御をStormworksに導入してみる',
			},
			{
				title: 'A [bracket] title',
				href: '261212-1-init.md',
				note: 'Astroでブログを作ることにした',
			},
			{
				title: '壊れた記事',
				href: 'broken/',
				note: '変換できなかった',
			},
		],
	});
	assert.equal(
		text,
		`# moko256's blog

> 日記を兼ねた備忘録。技術系の話が多くなる予定。

## 記事

- [速度型PI-D](261213-1-pi-d.md): 速度型 + 微分先行型PID制御をStormworksに導入してみる
- [A \\[bracket\\] title](261212-1-init.md): Astroでブログを作ることにした
- [壊れた記事](broken/): 変換できなかった
`,
	);
	assert.equal(text.includes('404.html'), false);
	assert.equal(text.includes('./'), false);
});

test('mdx imports are dropped and custom tags stay', () => {
	const source = `---
title: 'Hello'
description: 'A post'
pubDate: '2026-12-13'
---
import Foo from './Foo.astro';

## Body

<Shout>hi</Shout>
`;
	const markdown = sourceToMarkdown(source, '.mdx');
	assert.equal(
		markdown,
		`# Hello

A post

作成日: 2026-12-13

## Body

<Shout>
  hi
</Shout>
`,
	);
	assert.equal(markdown.includes('import '), false);
	assert.equal(markdown.startsWith('---'), false);
});

test('published posts keep their body and lift frontmatter', () => {
	const init = sourceToMarkdown(readFileSync('blog/261212-1-init.md', 'utf8'), '.md');
	assert.match(init, /^# ブログを作りました\n\nAstroでブログを作ることにした\n\n作成日: 2026-12-12\n/);
	assert.match(init, /## 機能/);
	assert.equal(init.includes('import '), false);

	const fields = parseFrontmatter("title: 'テンプレート'\npubDate: '2026-12-12'\n#updatedDate: '2026-12-12'\n");
	assert.deepEqual(fields, { title: 'テンプレート', pubDate: '2026-12-12' });

	const pid = sourceToMarkdown(readFileSync('blog/261213-1-pi-d.mdx', 'utf8'), '.mdx');
	assert.match(pid, /^# 【Stormworks Advent Calendar 2026】/);
	assert.match(pid, /作成日: 2026-12-13/);
	assert.equal(pid.includes('import '), false);
	assert.match(pid, /<Shout>/);
	assert.match(pid, /<Math/);
	assert.match(pid, /<BlogImage /);
});
