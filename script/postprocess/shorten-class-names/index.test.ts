import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { HtmlFile } from '../plugins.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from '../html.ts';
import { scopeName, shortenClassNames } from './index.ts';

function run(html: string) {
	const tree = parseHtmlDocument(html);
	const file: HtmlFile = { path: 'page.html', cwd: '.', data: {} };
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

test('reads id, then class, then astro attributes and writes them back in place', () => {
	const { html, changed } = run(
		'<!doctype html><html><head><style>#main.prose[data-astro-cid-zzz][data-astro-cid-aaa]{color:#fff}</style></head><body><div class="prose" id="main" data-astro-cid-zzz data-astro-cid-aaa></div></body></html>',
	);
	assert.equal(changed, true);
	assert.match(html, /<div class="b" id="a" c="" d="">/);
	assert.match(html, /#a\.b\[c\]\[d\]\{color:#fff\}/);
	assert.doesNotMatch(html, /main|prose|data-astro-cid/);
});

test('reuses a name across elements and keeps a digit-leading astro attribute', () => {
	const { html } = run(
		'<!doctype html><html><head><style>.title[data-astro-cid-5abc]{color:red}#sub{color:blue}</style></head><body><h1 id="heading" class="title"></h1><p class="title" id="sub" data-astro-cid-5abc></p></body></html>',
	);
	assert.match(html, /<h1 id="a" class="b">/);
	assert.match(html, /<p class="b" id="c" d="">/);
	assert.match(html, /\.b\[d\]\{color:red\}#c\{color:blue\}/);
});

test('gives one short name when the same token is both an id and a class', () => {
	const { html } = run(
		'<!doctype html><html><head><style>#title.title{color:red}</style></head><body><h1 id="title" class="title"></h1></body></html>',
	);
	assert.match(html, /<h1 id="a" class="a">/);
	assert.match(html, /#a\.a\{color:red\}/);
});

test('rewrites id reference lists on the elements that point at them', () => {
	const { html } = run(
		'<!doctype html><label for="main" aria-labelledby="main sub"><input id="main"><input id="sub"></label>',
	);
	assert.match(html, /<label for="a" aria-labelledby="a b">/);
	assert.match(html, /<input id="a">/);
	assert.match(html, /<input id="b">/);
});

test('renames id references and leaves a hex color in a declaration', () => {
	const { html } = run(
		'<!doctype html><svg><path id="face"></path><use href="#face" xlink:href="#face"></use></svg><style>#face{fill:#face;background:url(#face)}</style>',
	);
	assert.match(html, /<path id="a">/);
	assert.match(html, /href="#a"/);
	assert.match(html, /xlink:href="#a"/);
	assert.match(html, /#a\{fill:#face;background:url\(#a\)\}/);
});

test('stops on the first walk and leaves ids and astro attributes unchanged', () => {
	const source =
		'<!doctype html><html><head><style>#main[data-astro-cid-abc]{color:red}</style></head><body><p id="main" class="prose" data-astro-cid-abc></p><script>var x = 1</script></body></html>';
	const { html, changed } = run(source);
	assert.equal(changed, undefined);
	assert.match(html, /id="main"/);
	assert.match(html, /class="prose"/);
	assert.match(html, /data-astro-cid-abc/);
	assert.match(html, /#main\[data-astro-cid-abc\]\{color:red\}/);
});

test('assigns document ids with the same short names, skipping reserved words', () => {
	const count = 130;
	const body = Array.from({ length: count }, (_, index) => `<i id="n${index}"></i>`).join('');
	const { html } = run(`<!doctype html><html><body>${body}</body></html>`);
	const shorts = [...html.matchAll(/<i id="([^"]*)">/g)].map((match) => match[1]);
	assert.deepEqual(
		shorts,
		Array.from({ length: count }, (_, index) => scopeName(index)),
	);
	assert.equal(shorts[0], 'a');
	assert.equal(shorts.includes('do'), false);

	const names = Array.from({ length: 1200 }, (_, index) => scopeName(index));
	assert.equal(names[25], 'z');
	assert.equal(names[26], 'aa');
	assert.equal(new Set(names).size, names.length);
	for (const word of ['do', 'id', 'if', 'in', 'is', 'or', 'to', 'all', 'alt', 'and', 'any']) {
		assert.equal(names.includes(word), false, word);
	}
});
