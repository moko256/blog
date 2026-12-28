import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PurgeCSS, type UserDefinedOptions } from 'purgecss';
import { test } from 'vitest';
import type { HtmlFile } from '../plugins.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from '../html.ts';
import { mergeAttributeStyles } from '../merge-attribute-styles/index.ts';
import { inlineCss } from './index.ts';
import { inlineStylesheetGroup, joinCss, stylesheetLinkGroupsIn } from './stylesheets.ts';

function rawCssFromPurgeOptions(options: UserDefinedOptions | string | undefined): string[] {
	if (!options || typeof options === 'string' || !options.css) return [];
	const received: string[] = [];
	for (const item of options.css) {
		if (typeof item === 'string') received.push(item);
		else if (item && typeof item === 'object' && 'raw' in item && typeof item.raw === 'string') {
			received.push(item.raw);
		}
	}
	return received;
}

async function withPurgeCssCalls<T>(run: () => Promise<T>): Promise<{ result: T; css: string[] }> {
	const css: string[] = [];
	const original = PurgeCSS.prototype.purge;
	PurgeCSS.prototype.purge = async function (userOptions) {
		css.push(...rawCssFromPurgeOptions(userOptions));
		return original.call(this, userOptions);
	};
	try {
		return { result: await run(), css };
	} finally {
		PurgeCSS.prototype.purge = original;
	}
}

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

test('registers attribute-style merging before css link inlining', async () => {
	const source = await readFile(new URL('../index.ts', import.meta.url), 'utf8');
	const mergeAt = source.indexOf('\tmergeAttributeStyles,');
	const inlineAt = source.indexOf('\t[inlineCss,');
	const variablesAt = source.indexOf('\tshortenCssVariables,');
	const namesAt = source.indexOf('\tshortenClassNames,');
	assert.ok(mergeAt >= 0);
	assert.ok(inlineAt >= 0);
	assert.ok(variablesAt >= 0);
	assert.ok(namesAt >= 0);
	assert.ok(mergeAt < inlineAt);
	assert.ok(inlineAt < variablesAt);
	assert.ok(variablesAt < namesAt);
});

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

test('runs LightningCSS on purged stylesheet css with minify and baseline targets', async () => {
	const { html } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"></head><body><p class="used">x</p></body></html>',
		{
			'a.css':
				'.used { color: rgb(255, 0, 0); -webkit-transition: color 200ms; transition: color 200ms; } .gone { color: black; }',
		},
	);
	assert.match(html, /<style>\.used\{color:red;transition:color \.2s\}<\/style>/);
	assert.doesNotMatch(html, /\.gone|-webkit-|rgb\(/);
});

test('runs LightningCSS on css generated from repeated style attributes', async () => {
	const { html } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"></head><body><p class="used" style="color: rgb(255, 0, 0); margin: 0px">x</p><p class="used" style="margin:0px;color:rgb(255,0,0)">y</p></body></html>',
		{
			'a.css': '.used{color:blue}',
		},
	);
	assert.match(html, /<style>\.used\{color:#00f\}<\/style>/);
	assert.match(html, /<style>\.pc-0,\.pc-1\{color:red;margin:0\}<\/style>/);
	assert.doesNotMatch(html, /style="/);
	assert.doesNotMatch(html, /rgb\(/);
});

test('preserves merge order when later css repeats a selector', async () => {
	const { html } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/first.css"><link rel="stylesheet" href="/blog/_astro/second.css"></head><body><p class="item">x</p></body></html>',
		{
			'first.css': '.item{color:red}',
			'second.css': '.item{color:blue}',
		},
	);
	assert.match(html, /<style>\.item\{color:#00f\}<\/style>/);
	assert.doesNotMatch(html, /color:red/);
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
	assert.match(html, /<body><style>\.body\{color:#00f\}<\/style>/);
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
		/<style>\.a\{color:red\}<\/style><style>\.mid\{color:green\}<\/style><style>\.b\{color:#00f\}<\/style>/,
	);
});

test('runs attribute-style merging first, then merges same-hierarchy links', async () => {
	const dist = await distWithCss({
		'a.css': '.item{color:red}',
		'b.css': '.item{margin:0}',
	});
	const tree = parseHtmlDocument(
		'<!doctype html><html><head><style>.lead{color:green}.lead{padding:0}</style><link rel="stylesheet" href="/blog/_astro/a.css"><link rel="stylesheet" href="/blog/_astro/b.css"></head><body><p class="lead item">x</p></body></html>',
	);
	const file: HtmlFile = { path: path.join(dist, 'page.html'), cwd: dist, data: {} };

	await mergeAttributeStyles()(tree, file);
	assert.match(stringifyHtmlDocument(tree), /<style>\.lead\{color:green;padding:0\}<\/style>/);
	assert.match(stringifyHtmlDocument(tree), /rel="stylesheet"/);

	await inlineCss({ dist, repoRoot: dist })(tree, file);
	const html = stringifyHtmlDocument(tree);
	assert.match(html, /<style>\.lead\{color:green;padding:0\}<\/style>/);
	assert.match(html, /<style>\.item\{color:red;margin:0\}<\/style>/);
	assert.doesNotMatch(html, /rel="stylesheet"/);
	assert.equal(html.match(/<style>/g)?.length, 2);
});

test('passes the merged same-hierarchy css to PurgeCSS as one stylesheet', async () => {
	const first = '.used{color:red}.gone{color:black}';
	const second = '.keep{margin:0}.gone{padding:0}';
	const { css } = await withPurgeCssCalls(() =>
		runInline(
			'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"><link rel="stylesheet" href="/blog/_astro/b.css"></head><body><p class="used keep">x</p></body></html>',
			{ 'a.css': first, 'b.css': second },
		),
	);
	assert.deepEqual(css, [joinCss([first, second])]);
});

test('drops unused kiso file-selector-button rules after PurgeCSS', async () => {
	const { html } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"></head><body><p>file</p></body></html>',
		{
			'a.css':
				'*,::before,::after,::backdrop{box-sizing:border-box}:where(button,input),::file-selector-button{border-width:1px}::placeholder{opacity:unset}',
		},
	);
	assert.doesNotMatch(html, /file-selector-button/);
	assert.doesNotMatch(html, /::placeholder/);
	assert.match(html, /::backdrop/);
	assert.match(html, /:before|:after|::before|::after/);
});

test('keeps kiso file-selector-button rules when the page has a file input', async () => {
	const { html } = await runInline(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"></head><body><input type="file"><textarea></textarea></body></html>',
		{
			'a.css': '::file-selector-button{border-width:1px}::placeholder{opacity:unset}',
		},
	);
	assert.match(html, /::file-selector-button/);
	assert.match(html, /::placeholder/);
});

test('inlines css as given and does not run PurgeCSS', async () => {
	const tree = parseHtmlDocument(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"><link rel="stylesheet" href="/blog/_astro/b.css"></head><body><p class="used">x</p></body></html>',
	);
	const groups = stylesheetLinkGroupsIn(tree);
	const css = '.used{color:red}.gone{color:black}\n.keep{margin:0}';
	const { css: purgeCalls } = await withPurgeCssCalls(async () => {
		inlineStylesheetGroup(groups[0]!, css);
	});
	const html = stringifyHtmlDocument(tree);
	assert.deepEqual(purgeCalls, []);
	assert.equal(html.match(/<style>/g)?.length, 1);
	assert.doesNotMatch(html, /rel="stylesheet"/);
	assert.match(html, /\.used\{color:red\}/);
	assert.match(html, /\.gone\{color:black\}/);
	assert.match(html, /\.keep\{margin:0\}/);
});
