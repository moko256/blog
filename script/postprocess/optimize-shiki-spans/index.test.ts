import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { HtmlFile } from '../plugins.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from '../html.ts';
import { shortenClassNames } from '../shorten-class-names/index.ts';
import { optimizeShikiSpans } from './index.ts';

function run(html: string) {
	const tree = parseHtmlDocument(html);
	const file: HtmlFile = { path: 'page.html', cwd: '.', data: {} };
	optimizeShikiSpans()(tree, file);
	return { html: stringifyHtmlDocument(tree), changed: file.data.changed };
}

function textOf(html: string): string {
	return parseHtmlDocument(html)
		.children.flatMap(function collect(node): string[] {
			if (node.type === 'text') return [node.value];
			if ('children' in node) return node.children.flatMap(collect);
			return [];
		})
		.join('');
}

test('unwraps attribute-less spans inside code and keeps spans that still have attributes', () => {
	const { html, changed } = run(
		'<!doctype html><pre><code><span><span class="ar">state_i </span><span class="as">=</span><span class="at"> 0</span></span>\n<span></span>\n<span><span class="as">end</span></span></code></pre>',
	);
	assert.equal(changed, true);
	assert.equal(
		html,
		'<!doctype html><html><head></head><body><pre><code><span class="ar">state_i </span><span class="as">=</span><span class="at"> 0</span>\n\n<span class="as">end</span></code></pre></body></html>',
	);
});

test('unwraps nested attribute-less spans and leaves code text unchanged', () => {
	const source =
		'<!doctype html><code><span><span><span class="tok">a</span></span> <span>b</span></span></code>';
	const { html } = run(source);
	assert.equal(html, '<!doctype html><html><head></head><body><code><span class="tok">a</span> b</code></body></html>');
	assert.equal(textOf(html), textOf(source));
});

test('keeps a span that still has a style, id, or data attribute', () => {
	const { html, changed } = run(
		'<!doctype html><code><span style="color:#f97583">if</span><span id="x">x</span><span data-language="lua">y</span></code>',
	);
	assert.equal(changed, undefined);
	assert.match(html, /<span style="color:#f97583">if<\/span>/);
	assert.match(html, /<span id="x">x<\/span>/);
	assert.match(html, /<span data-language="lua">y<\/span>/);
});

test('does not unwrap attribute-less spans outside code', () => {
	const { html, changed } = run('<!doctype html><p><span>plain</span></p><code><span>in</span></code>');
	assert.equal(changed, true);
	assert.match(html, /<p><span>plain<\/span><\/p>/);
	assert.match(html, /<code>in<\/code>/);
});

test('leaves inline code without spans unchanged', () => {
	const source = '<!doctype html><p>see <code>state_i</code></p>';
	const { html, changed } = run(source);
	assert.equal(changed, undefined);
	assert.match(html, /<code>state_i<\/code>/);
});

test('unwraps line spans after unused classes are removed', () => {
	const tree = parseHtmlDocument(
		'<!doctype html><html><head><style>.tok{color:red}</style></head><body><pre><code><span class="line"><span class="tok">local</span></span></code></pre></body></html>',
	);
	const file: HtmlFile = { path: 'page.html', cwd: '.', data: {} };
	shortenClassNames()(tree, file);
	optimizeShikiSpans()(tree, file);
	const html = stringifyHtmlDocument(tree);
	assert.equal(html.includes('<span class="a">local</span>'), true);
	assert.doesNotMatch(html, /<span>/);
	assert.doesNotMatch(html, /line|tok/);
});

test('is idempotent on a second pass', () => {
	const first = run('<!doctype html><code><span><span class="ar">x</span></span></code>');
	const second = run(first.html);
	assert.equal(second.changed, undefined);
	assert.equal(second.html, first.html);
});
