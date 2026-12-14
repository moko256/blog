import assert from 'node:assert/strict';
import { test } from 'vitest';
import { parseHtmlDocument, stringifyHtmlDocument } from './html-hast.mjs';
import { shortenClassNames } from './shorten-class-names.mjs';

function run(html) {
	const tree = parseHtmlDocument(html);
	const file = { path: 'page.html', cwd: '.', data: {} };
	shortenClassNames()(tree, file);
	return { html: stringifyHtmlDocument(tree), changed: file.data.changed };
}

test('assigns short names in order of first appearance and writes them into style', () => {
	const { html, changed } = run(
		'<!doctype html><html><head><style>.title{color:red}.prose h1:not(.prose>:first-child){margin:0}.prose-extra{color:blue}</style></head><body><p class="prose title">x</p><p class="prose-extra prose">y</p></body></html>',
	);
	assert.equal(changed, true);
	assert.match(html, /<p class="a b">x<\/p><p class="c a">y<\/p>/);
	assert.match(html, /\.b\{color:red\}\.a h1:not\(\.a>:first-child\)\{margin:0\}\.c\{color:blue\}/);
	assert.doesNotMatch(html, /prose|title/);
});

test('reuses the first short name and leaves strings, comments, and urls alone', () => {
	const { html } = run(
		'<!doctype html><html><head><style>/* .prose */ .prose{content:".prose";background:url("./prose.woff");font-size:.5em}.other{color:blue}</style></head><body><i class="prose"></i><b class="prose other"></b></body></html>',
	);
	assert.match(html, /<i class="a">/);
	assert.match(html, /<b class="a b">/);
	assert.match(html, /\/\* \.prose \*\/ \.a\{content:"\.prose";background:url\("\.\/prose\.woff"\);font-size:\.5em\}\.b\{color:blue\}/);
});

test('does not shorten a longer selector when only the prefix is a class', () => {
	const { html } = run(
		'<!doctype html><html><head><style>.prose{color:red}.prose-extra{color:blue}</style></head><body class="prose"></body></html>',
	);
	assert.match(html, /<body class="a">/);
	assert.match(html, /\.a\{color:red\}\.prose-extra\{color:blue\}/);
});

test('stops on the first walk when a script is present and leaves classes unchanged', () => {
	const source =
		'<!doctype html><html><head><style>.prose{color:red}</style></head><body><p class="prose">x</p><script>var x = 1</script><p class="later">y</p></body></html>';
	const { html, changed } = run(source);
	assert.equal(changed, undefined);
	assert.match(html, /class="prose"/);
	assert.match(html, /class="later"/);
	assert.match(html, /\.prose\{color:red\}/);
	assert.match(html, /<script>var x = 1<\/script>/);
});

test('stops on an event handler or a javascript url before writing names back', () => {
	const click = run('<!doctype html><p class="prose" onclick="alert(1)">x</p>');
	assert.equal(click.changed, undefined);
	assert.match(click.html, /class="prose"/);
	assert.match(click.html, /onclick="alert\(1\)"/);

	const link = run('<!doctype html><a class="prose" href="javascript:void(0)">x</a>');
	assert.equal(link.changed, undefined);
	assert.match(link.html, /class="prose"/);
	assert.match(link.html, /href="javascript:void\(0\)"/);
});

test('keeps shortening when the only script is a json data block', () => {
	const { html, changed } = run(
		'<!doctype html><html><head><script type="application/ld+json">{"@type":"Article"}</script></head><body><p class="prose">x</p></body></html>',
	);
	assert.equal(changed, true);
	assert.match(html, /<p class="a">x<\/p>/);
	assert.match(html, /application\/ld\+json/);
});
