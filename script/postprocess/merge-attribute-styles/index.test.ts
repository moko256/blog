import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { HtmlFile } from '../plugins.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from '../html.ts';
import { mergeAttributeStyles } from './index.ts';

async function run(html: string) {
	const tree = parseHtmlDocument(html);
	const file: HtmlFile = { path: 'page.html', cwd: '.', data: {} };
	await mergeAttributeStyles()(tree, file);
	return { html: stringifyHtmlDocument(tree), changed: file.data.changed };
}

test('merges the same selector once, purges unused rules, and keeps declaration order', async () => {
	const { html, changed } = await run(
		'<!doctype html><html><head><style>.used{color:red}.unused{color:blue}.used{margin:0}</style></head><body><p class="used">x</p></body></html>',
	);
	assert.equal(changed, true);
	assert.match(html, /<style>\.used\{color:red;margin:0\}<\/style>/);
	assert.doesNotMatch(html, /unused/);
});

test('keeps distinct selectors in appearance order while folding a later duplicate', async () => {
	const { html } = await run(
		'<!doctype html><html><head><style>.b{color:blue}.a{color:red}.b{margin:0}.a{padding:0}</style></head><body><p class="a b"></p></body></html>',
	);
	assert.match(html, /<style>\.b\{color:#00f;margin:0\}\.a\{color:red;padding:0\}<\/style>/);
});

test('merges inside one at-rule and leaves the same selector in another hierarchy', async () => {
	const { html } = await run(
		'<!doctype html><html><head><style>.a{color:red}@media (min-width: 720px){.a{color:blue}.b{color:green}.a{margin:0}}.a{padding:0}</style></head><body><p class="a b"></p></body></html>',
	);
	assert.match(
		html,
		/<style>\.a\{color:red;padding:0\}@media \(width>=720px\)\{\.a\{color:#00f;margin:0\}\.b\{color:green\}\}<\/style>/,
	);
});

test('treats combinator whitespace as the same hierarchy and keeps descendant selectors apart', async () => {
	const { html } = await run(
		'<!doctype html><html><head><style>.a > .b{color:red}.a.b{margin:1px}.a>.b{padding:0}.a .b{color:blue}</style></head><body><p class="a"><b class="b"></b></p></body></html>',
	);
	assert.match(html, /\.a>\.b\{color:red;padding:0\}\.a\.b\{margin:1px\}\.a \.b\{color:#00f\}/);
});

test('folds a repeated selector list and leaves strings, comments, and imports in place', async () => {
	const { html } = await run(
		'<!doctype html><html><head><style>@import "a.css";.a{content:"}";color:red}/* } .a */.a,.b{margin:0}.a, .b{padding:0}</style></head><body><p class="a b"></p></body></html>',
	);
	assert.match(html, /@import "a\.css";\.a\{content:"\}";color:red\}/);
	assert.match(html, /\.a,\.b\{margin:0;padding:0\}/);
	assert.doesNotMatch(html, /\/\* \} \.a \*\//);
});

test('writes each style element back in its own place', async () => {
	const { html } = await run(
		'<!doctype html><html><head><style>.a{color:red}.a{margin:0}</style><style>.b{color:blue}</style></head><body><p class="a b"></p></body></html>',
	);
	assert.match(html, /<style>\.a\{color:red;margin:0\}<\/style><style>\.b\{color:#00f\}<\/style>/);
});

test('still writes LightningCSS output when every rule is already used once', async () => {
	const source =
		'<!doctype html><html><head><style>.a{color:red}@media (min-width: 720px){:root{font-size:1.1em}}</style></head><body><p class="a"></p></body></html>';
	const { html, changed } = await run(source);
	assert.equal(changed, true);
	assert.match(html, /<style>\.a\{color:red\}@media \(width>=720px\)\{:root\{font-size:1\.1em\}\}<\/style>/);
});

test('drops unused kiso file-selector-button rules after PurgeCSS', async () => {
	const { html } = await run(
		'<!doctype html><html><head><style>::file-selector-button{border-width:1px}::backdrop{box-sizing:border-box}</style></head><body><p>x</p></body></html>',
	);
	assert.doesNotMatch(html, /file-selector-button/);
	assert.match(html, /::backdrop/);
});

test('keeps font faces and keyframes around the merged rule', async () => {
	const { html } = await run(
		'<!doctype html><html><head><style>@font-face{font-family:A;src:url(a.woff)}.a{color:red}@font-face{font-family:B;src:url(b.woff)}@keyframes spin{from{opacity:0}to{opacity:1}}.a{margin:0}</style></head><body><p class="a"></p></body></html>',
	);
	assert.match(
		html,
		/<style>@font-face\{font-family:A;src:url\(a\.woff\)}\.a\{color:red;margin:0}@font-face\{font-family:B;src:url\(b\.woff\)}@keyframes spin\{0%\{opacity:0}to\{opacity:1}}<\/style>/,
	);
});

test('runs LightningCSS on purged attribute-style css with minify and baseline targets', async () => {
	const { html } = await run(
		'<!doctype html><html><head><style>.used { color: rgb(255, 0, 0); -webkit-transition: color 200ms; transition: color 200ms; } .unused { color: blue; }</style></head><body><p class="used">x</p></body></html>',
	);
	assert.match(html, /<style>\.used\{color:red;transition:color \.2s\}<\/style>/);
	assert.doesNotMatch(html, /unused|-webkit-|rgb\(/);
});
