import assert from 'node:assert/strict';
import test from 'node:test';
import { compressMathSvg, renderTex } from '../../src/math/render-tex.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from './html-hast.mjs';
import { shareSvgGroups } from './purge-duplicate-groups.mjs';

function page(body) {
	return `<!doctype html><html><body>${body}</body></html>`;
}

function svg(inner) {
	return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${inner}</svg>`;
}

function run(html) {
	const tree = parseHtmlDocument(html);
	const file = { path: 'page.html', cwd: '.', data: {} };
	shareSvgGroups()(tree, file);
	return { html: stringifyHtmlDocument(tree), removed: file.data.svgGroupsRemoved };
}

test('drops a later group with the same id and the same content', () => {
	const group = '<g id="star"><path d="M0 0"></path></g>';
	const { html, removed } = run(page(`${svg(group)}${svg(group)}${svg(group)}`));
	assert.equal(removed, 2);
	assert.equal(html.match(/<g id="star">/g)?.length, 1);
	assert.equal(html.match(/<svg /g)?.length, 3);
});

test('keeps a group when the id matches but the content does not', () => {
	const html = page(
		[
			svg('<g id="star" transform="translate(0)"><path d="M0"></path></g>'),
			svg('<g id="star" transform="translate(1)"><path d="M0"></path></g>'),
			svg('<g id="star"><path d="M1"></path></g>'),
		].join(''),
	);
	const purged = run(html);
	assert.equal(purged.removed, 0);
	assert.equal(purged.html.match(/<g id="star"/g)?.length, 3);
	assert.match(purged.html, /translate\(0\)/);
	assert.match(purged.html, /translate\(1\)/);
	assert.match(purged.html, /d="M1"/);
});

test('keeps groups that have no id, and keeps the sibling after a removal', () => {
	const { html } = run(
		page(
			svg(
				[
					'<g><path d="M0"></path></g>',
					'<g><path d="M0"></path></g>',
					'<g id="a"><path d="M0"></path></g>',
					'<g id="a"><path d="M0"></path></g>',
					'<g id="b"><path d="M1"></path></g>',
				].join(''),
			),
		),
	);
	assert.equal(html.match(/<g>/g)?.length, 2);
	assert.equal(html.match(/<g id="a">/g)?.length, 1);
	assert.equal(html.match(/<g id="b">/g)?.length, 1);
});

test('shares MathJax glyph groups and leaves the surrounding HTML in place', () => {
	const glyph = (equation) =>
		`<defs><path id="MJX-${equation}-NCM-I-1D452" d="M124 129"></path></defs><use xlink:href="#MJX-${equation}-NCM-I-1D452"></use>`;
	const { html, removed } = run(
		page(`<div class="math">${svg(glyph(1))}</div><p>and</p><div class="math">${svg(glyph(4))}</div>`),
	);
	assert.equal(removed, 1);
	assert.equal(html.match(/d="M124 129"/g)?.length, 1);
	assert.equal(html.match(/<g id="mjx0">/g)?.length, 1);
	assert.equal(html.match(/xlink:href="#mjx0"/g)?.length, 2);
	assert.match(html, /<div class="math">/);
	assert.match(html, /<p>and<\/p>/);
	const again = run(html);
	assert.equal(again.removed, 0);
	assert.equal(again.html, html);
});

test('removes an empty defs after the glyph group is purged', () => {
	const glyph = (equation) =>
		`<defs><path id="MJX-${equation}-NCM-N-28" d="M1"></path></defs><use href="#MJX-${equation}-NCM-N-28"></use>`;
	const { html } = run(page(`${svg(glyph(1))}${svg(glyph(2))}`));
	assert.equal(html.match(/<defs>/g)?.length, 1);
	assert.equal(html.match(/href="#mjx0"/g)?.length, 2);
});

test('formula SVGs keep one copy of a repeated glyph path', async () => {
	const first = await compressMathSvg(await renderTex('e(t)', false));
	const second = await compressMathSvg(await renderTex('t', false));
	const before = first.length + second.length;
	const { html } = run(page(first + second));
	const paths = [...html.matchAll(/\bd="([^"]+)"/g)].map((match) => match[1]);
	assert.equal(new Set(paths).size, paths.length);
	assert.ok(html.length < before, `expected a smaller document, ${html.length} >= ${before}`);

	const ids = new Set([...html.matchAll(/\bid="(mjx[^"]+)"/g)].map((match) => match[1]));
	for (const href of html.matchAll(/\bhref="#(mjx[^"]+)"/g)) {
		assert.ok(ids.has(href[1]), href[1]);
	}
	const svgs = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map((match) => match[0]);
	assert.equal(svgs.length, 2);
	assert.doesNotMatch(svgs[1], /<path\b/);
	assert.match(svgs[1], /<use\b[^>]*href="#mjx[^"]+"/);
	assert.match(first, /id="MJX-\d+-NCM-/);
});
