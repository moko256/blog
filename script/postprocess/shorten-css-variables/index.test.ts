import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { HtmlFile } from '../plugins.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from '../html.ts';
import { mergeAttributeStyles } from '../merge-attribute-styles/index.ts';
import { variableName, shortenCssVariables } from './index.ts';

function run(html: string) {
	const tree = parseHtmlDocument(html);
	const file: HtmlFile = { path: 'page.html', cwd: '.', data: {} };
	shortenCssVariables()(tree, file);
	return { html: stringifyHtmlDocument(tree), changed: file.data.changed };
}

test('assigns short names in order of first appearance', () => {
	const { html, changed } = run(
		'<!doctype html><html><head><style>:root{--primary:black;--secondary:gray}html{color:var(--secondary)}a{color:var(--link)}</style></head><body></body></html>',
	);
	assert.equal(changed, true);
	assert.match(html, /:root\{--a:black;--b:gray\}/);
	assert.match(html, /html\{color:var\(--b\)\}/);
	assert.match(html, /a\{color:var\(--c\)\}/);
	assert.doesNotMatch(html, /--primary|--secondary|--link/);
});

test('renames both the declaration and var() to the same short name', () => {
	const { html } = run(
		'<!doctype html><html><head><style>:root{--primary:black}html{color:var(--primary)}</style></head><body></body></html>',
	);
	assert.match(html, /:root\{--a:black\}/);
	assert.match(html, /html\{color:var\(--a\)\}/);
	assert.doesNotMatch(html, /--primary/);
});

test('leaves unused variables already removed by PurgeCSS gone', async () => {
	const tree = parseHtmlDocument(
		'<!doctype html><html><head><style>:root{--primary:black}.used{color:var(--primary)}.gone{--unused:red;color:var(--unused)}</style></head><body><p class="used">x</p></body></html>',
	);
	const file: HtmlFile = { path: 'page.html', cwd: '.', data: {} };
	await mergeAttributeStyles()(tree, file);
	const purged = stringifyHtmlDocument(tree);
	assert.doesNotMatch(purged, /--unused|\.gone/);
	assert.match(purged, /--primary/);

	shortenCssVariables()(tree, file);
	const html = stringifyHtmlDocument(tree);
	assert.doesNotMatch(html, /--unused|\.gone|--primary/);
	assert.match(html, /--a:black/);
	assert.match(html, /var\(--a\)/);
});

test('stops when a script is present and leaves variables unchanged', () => {
	const source =
		'<!doctype html><html><head><style>:root{--primary:black}html{color:var(--primary)}</style></head><body><p>x</p><script>var x = 1</script></body></html>';
	const { html, changed } = run(source);
	assert.equal(changed, undefined);
	assert.match(html, /--primary/);
	assert.match(html, /var\(--primary\)/);
	assert.match(html, /<script>var x = 1<\/script>/);
});

test('keeps env() names and skips reserved short names', () => {
	const { html } = run(
		'<!doctype html><html><head><style>:root{--primary:black}a{padding:env(--safe-area-inset-top);color:var(--primary)}</style></head><body></body></html>',
	);
	assert.match(html, /env\(--safe-area-inset-top\)/);
	assert.match(html, /--a:black/);
	assert.match(html, /var\(--a\)/);
	assert.doesNotMatch(html, /--primary/);

	const names = Array.from({ length: 40 }, (_, index) => variableName(index));
	assert.equal(names[0], '--a');
	assert.equal(names.includes('--do'), false);
	assert.equal(new Set(names).size, names.length);
	for (const name of names) assert.match(name, /^--[a-z]+$/);
});

test('does not collide with an env() name that already uses a short ident', () => {
	assert.equal(variableName(0, new Set(['--a'])), '--b');
	const { html } = run(
		'<!doctype html><html><head><style>a{padding:env(--a);color:var(--primary)}:root{--primary:black}</style></head><body></body></html>',
	);
	assert.match(html, /env\(--a\)/);
	assert.match(html, /--b:black/);
	assert.match(html, /var\(--b\)/);
});
