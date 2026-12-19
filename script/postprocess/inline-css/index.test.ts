import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'vitest';
import type { HtmlFile } from '../plugins.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from '../html.ts';
import { mergeAttributeStyles } from '../merge-attribute-styles/index.ts';
import { inlineCss } from './index.ts';
import { joinCss, stylesheetLinkGroupsIn } from './stylesheets.ts';

async function distWithCss(files: Record<string, string>) {
	const dist = await mkdtemp(path.join(tmpdir(), 'inline-css-'));
	await mkdir(path.join(dist, '_astro'));
	for (const [name, css] of Object.entries(files)) {
		await writeFile(path.join(dist, '_astro', name), css);
	}
	return dist;
}

async function runInline(html: string, files: Record<string, string>) {
	const dist = await distWithCss(files);
	const tree = parseHtmlDocument(html);
	const file: HtmlFile = { path: path.join(dist, 'page.html'), cwd: dist, data: {} };
	await inlineCss({ dist, repoRoot: dist })(tree, file);
	return { html: stringifyHtmlDocument(tree), tree, file, dist };
}

test('joins stylesheet text in the given order', () => {
	assert.equal(joinCss(['.a{color:red}', '.b{color:blue}']), '.a{color:red}\n.b{color:blue}');
	assert.equal(joinCss(['.a{color:red}', '', '.b{color:blue}']), '.a{color:red}\n.b{color:blue}');
});

test('groups stylesheet links that share a parent and keeps document order', () => {
	const tree = parseHtmlDocument(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"><link rel="stylesheet" href="/blog/_astro/b.css"></head><body><link rel="stylesheet" href="/blog/_astro/c.css"></body></html>',
	);
	const groups = stylesheetLinkGroupsIn(tree);
	assert.equal(groups.length, 2);
	assert.deepEqual(
		groups[0]!.map((link) => link.href),
		['/blog/_astro/a.css', '/blog/_astro/b.css'],
	);
	assert.deepEqual(
		groups[1]!.map((link) => link.href),
		['/blog/_astro/c.css'],
	);
});

test('starts a new group when a style or a different media sits between links', () => {
	const tree = parseHtmlDocument(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"><style>.x{color:red}</style><link rel="stylesheet" href="/blog/_astro/b.css"><link rel="stylesheet" href="/blog/_astro/c.css" media="print"></head><body></body></html>',
	);
	const groups = stylesheetLinkGroupsIn(tree);
	assert.deepEqual(
		groups.map((group) => group.map((link) => link.href)),
		[['/blog/_astro/a.css'], ['/blog/_astro/b.css'], ['/blog/_astro/c.css']],
	);
});

test('merges same-hierarchy links into one css, purges it, and writes one style', async () => {
	const { html, file } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"><link rel="stylesheet" href="/blog/_astro/b.css"></head><body><p class="used keep">x</p></body></html>',
		{
			'a.css': '.used{color:red}.gone{color:black}',
			'b.css': '.keep{margin:0}.gone{padding:0}',
		},
	);
	assert.equal(file.data.changed, true);
	assert.equal(html.match(/<style>/g)?.length, 1);
	assert.doesNotMatch(html, /rel="stylesheet"/);
	assert.match(html, /\.used\{color:red\}/);
	assert.match(html, /\.keep\{margin:0\}/);
	assert.doesNotMatch(html, /\.gone/);
	assert.ok(html.indexOf('.used') < html.indexOf('.keep'));
});

test('preserves merge order when later css repeats a selector', async () => {
	const { html } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/first.css"><link rel="stylesheet" href="/blog/_astro/second.css"></head><body><p class="item">x</p></body></html>',
		{
			'first.css': '.item{color:red}',
			'second.css': '.item{color:blue}',
		},
	);
	assert.match(html, /<style>\.item\{color:red\}\s*\.item\{color:blue\}<\/style>/);
});

test('leaves stylesheet links in different parents as separate styles', async () => {
	const { html } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/head.css"></head><body><link rel="stylesheet" href="/blog/_astro/body.css"><p class="head body">x</p></body></html>',
		{
			'head.css': '.head{color:red}',
			'body.css': '.body{color:blue}',
		},
	);
	assert.equal(html.match(/<style>/g)?.length, 2);
	assert.match(html, /<head>[\s\S]*<style>\.head\{color:red\}<\/style>[\s\S]*<\/head>/);
	assert.match(html, /<body><style>\.body\{color:blue\}<\/style>/);
});

test('keeps a style between two links and does not merge across it', async () => {
	const { html } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"><style>.mid{color:green}</style><link rel="stylesheet" href="/blog/_astro/b.css"></head><body><p class="a mid b">x</p></body></html>',
		{
			'a.css': '.a{color:red}',
			'b.css': '.b{color:blue}',
		},
	);
	assert.match(
		html,
		/<style>\.a\{color:red\}<\/style><style>\.mid\{color:green\}<\/style><style>\.b\{color:blue\}<\/style>/,
	);
});

test('lets the separate attribute-style plugin fold selectors after links become one style', async () => {
	const { tree, file } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"><link rel="stylesheet" href="/blog/_astro/b.css"></head><body><p class="item">x</p></body></html>',
		{
			'a.css': '.item{color:red}',
			'b.css': '.item{margin:0}',
		},
	);
	await mergeAttributeStyles()(tree, file);
	const html = stringifyHtmlDocument(tree);
	assert.match(html, /<style>\.item\{color:red;margin:0\}<\/style>/);
	assert.equal(html.match(/<style>/g)?.length, 1);
});
