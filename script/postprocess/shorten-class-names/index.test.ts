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
		'<!doctype html><html><head><script type="application/ld+json">{"@type":"Article"}</script><style>.prose{color:red}</style></head><body><p class="prose">x</p></body></html>',
	);
	assert.equal(changed, true);
	assert.match(html, /<p class="a">x<\/p>/);
	assert.match(html, /application\/ld\+json/);
	assert.match(html, /\.a\{color:red\}/);
});

test('reads id, then class, then astro attributes and writes them back as booleans', () => {
	const { html, changed } = run(
		'<!doctype html><html><head><style>#main.prose[data-astro-cid-zzz][data-astro-cid-aaa]{color:#fff}</style></head><body><div class="prose" id="main" data-astro-cid-zzz data-astro-cid-aaa></div></body></html>',
	);
	assert.equal(changed, true);
	assert.match(html, /<div class="b" id="a" c d>/);
	assert.match(html, /#a\.b\[c\]\[d\]\{color:#fff\}/);
	assert.doesNotMatch(html, /main|prose|data-astro-cid|c=""|d=""/);
});

test('reuses a name across elements and keeps a digit-leading astro attribute as a boolean', () => {
	const { html } = run(
		'<!doctype html><html><head><style>.title[data-astro-cid-5abc]{color:red}#sub{color:blue}</style></head><body><h1 id="heading" class="title"></h1><p class="title" id="sub" data-astro-cid-5abc></p></body></html>',
	);
	assert.match(html, /<h1 class="a">/);
	assert.doesNotMatch(html, /id="heading"|id="a"/);
	assert.match(html, /<p class="a" id="b" c>/);
	assert.match(html, /\.a\[c\]\{color:red\}#b\{color:blue\}/);
	assert.doesNotMatch(html, /data-astro-cid|c=""/);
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
	const css = Array.from({ length: count }, (_, index) => `#n${index}{color:red}`).join('');
	const { html } = run(`<!doctype html><html><head><style>${css}</style></head><body>${body}</body></html>`);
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

test('removes classes and astro attributes that page css does not select', () => {
	const { html, changed } = run(
		'<!doctype html><html><head><style>.keep[data-astro-cid-used]{color:red}</style></head><body><p class="keep drop" data-astro-cid-used data-astro-cid-gone title="stay" data-language="lua">x</p></body></html>',
	);
	assert.equal(changed, true);
	assert.match(html, /<p class="a" b title="stay" data-language="lua">x<\/p>/);
	assert.match(html, /\.a\[b\]\{color:red\}/);
	assert.doesNotMatch(html, /drop|gone|data-astro-cid|b=""/);
});

test('keeps a used astro attribute on html as a boolean and drops an unused one', () => {
	const used = run(
		'<!doctype html><html lang="ja" data-astro-cid-tldeq5d5><head><style>.title[data-astro-cid-tldeq5d5]{color:red}</style></head><body data-astro-cid-tldeq5d5><div class="title" data-astro-cid-tldeq5d5>x</div></body></html>',
	);
	assert.equal(used.changed, true);
	assert.match(used.html, /<html lang="ja" a>/);
	assert.match(used.html, /<body a>/);
	assert.match(used.html, /<div class="b" a>x<\/div>/);
	assert.match(used.html, /\.b\[a\]\{color:red\}/);
	assert.doesNotMatch(used.html, /data-astro-cid|a=""/);

	const unused = run(
		'<!doctype html><html lang="ja" data-astro-cid-gone><head><style>.title{color:red}</style></head><body data-astro-cid-gone><div class="title" data-astro-cid-gone>x</div></body></html>',
	);
	assert.match(unused.html, /<html lang="ja">/);
	assert.match(unused.html, /<body>/);
	assert.match(unused.html, /<div class="a">x<\/div>/);
	assert.match(unused.html, /\.a\{color:red\}/);
	assert.doesNotMatch(unused.html, /data-astro-cid|gone/);
});

test('keeps a used astro selector and leaves comments and strings alone', () => {
	const { html } = run(
		'<!doctype html><html><head><style>/* [data-astro-cid-keep] */ .title[data-astro-cid-keep]{content:"[data-astro-cid-keep]"}</style></head><body><p class="title" data-astro-cid-keep>x</p></body></html>',
	);
	assert.match(html, /\/\* \[data-astro-cid-keep\] \*\//);
	assert.match(html, /\.a\[b\]\{content:"\[data-astro-cid-keep\]"\}/);
	assert.match(html, /<p class="a" b>x<\/p>/);
	assert.doesNotMatch(html, /b=""/);
});

test('drops an unused astro attribute selector that css does not count as used', () => {
	const { html } = run(
		'<!doctype html><html><head><style>.title[ data-astro-cid-gone]{color:blue}.title[data-astro-cid-keep]{color:red}</style></head><body><p class="title" data-astro-cid-keep data-astro-cid-gone>x</p></body></html>',
	);
	assert.match(html, /\.a\{color:blue\}\.a\[b\]\{color:red\}/);
	assert.match(html, /<p class="a" b>x<\/p>/);
	assert.doesNotMatch(html, /data-astro-cid-gone|data-astro-cid-keep|b=""/);
});

test('keeps a class after the short-name mapping when css still selects it', () => {
	const { html } = run(
		'<!doctype html><html><head><style>.prose{color:red}</style></head><body><p class="prose unused">x</p></body></html>',
	);
	assert.match(html, /<p class="a">x<\/p>/);
	assert.match(html, /\.a\{color:red\}/);
	assert.doesNotMatch(html, /prose|unused/);
});

test('does not treat a class in a css comment or string as used', () => {
	const { html } = run(
		'<!doctype html><html><head><style>/* .ghost */ .keep{content:".ghost"}</style></head><body><p class="keep ghost">x</p></body></html>',
	);
	assert.match(html, /<p class="a">x<\/p>/);
	assert.match(html, /\/\* \.ghost \*\/ \.a\{content:"\.ghost"\}/);
	assert.doesNotMatch(html, /class="[^"]*ghost/);
});

test('removes an id that css and html do not use, and keeps a referenced id', () => {
	const { html } = run(
		'<!doctype html><html><head><style>.keep{color:red}</style></head><body><h2 id="heading" class="keep">Title</h2><a href="#note">go</a><p id="note">n</p><p id="orphan">o</p></body></html>',
	);
	assert.match(html, /<h2 class="a">Title<\/h2>/);
	assert.match(html, /<a href="#b">go<\/a>/);
	assert.match(html, /<p id="b">n<\/p>/);
	assert.match(html, /<p>o<\/p>/);
	assert.doesNotMatch(html, /heading|orphan|id="heading"/);
});

test('keeps an id that css selects or that a label points at', () => {
	const styled = run(
		'<!doctype html><html><head><style>#main{color:red}</style></head><body><div id="main"></div></body></html>',
	);
	assert.match(styled.html, /<div id="a">/);
	assert.match(styled.html, /#a\{color:red\}/);

	const labeled = run(
		'<!doctype html><label for="main"><input id="main"></label>',
	);
	assert.match(labeled.html, /<label for="a">/);
	assert.match(labeled.html, /<input id="a">/);
});

test('leaves unused classes in place when javascript stops the rename pass', () => {
	const source =
		'<!doctype html><html><head><style>.keep{color:red}</style></head><body><p class="keep unused">x</p><script>var x = 1</script></body></html>';
	const { html, changed } = run(source);
	assert.equal(changed, undefined);
	assert.match(html, /class="keep unused"/);
	assert.match(html, /\.keep\{color:red\}/);
});
