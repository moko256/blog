import assert from 'node:assert/strict';
import { test } from 'vitest';
import { renderTex } from '../../../src/math/render-tex.ts';
import type { HtmlFile } from '../plugins.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from '../html.ts';
import { optimizeMathjaxSvg } from './index.ts';

function page(body: string) {
	return `<!doctype html><html><body>${body}</body></html>`;
}

function svg(inner: string) {
	return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${inner}</svg>`;
}

function run(html: string) {
	const tree = parseHtmlDocument(html);
	const file: HtmlFile = { path: 'page.html', cwd: '.', data: {} };
	optimizeMathjaxSvg()(tree, file);
	return { html: stringifyHtmlDocument(tree), removed: file.data.svgGroupsRemoved };
}

test('leaves duplicate groups outside MathJax formulas in place', () => {
	const group = '<g id="star"><path d="M0 0"></path></g>';
	const html = page(`${svg(group)}${svg(group)}`);
	const result = run(html);
	assert.equal(result.removed, undefined);
	assert.equal(result.html.match(/<g id="star">/g)?.length, 2);
});

test('shares one MathJax glyph and keeps a different glyph beside it', () => {
	const glyph = (equation: number, name: string, d: string) =>
		`<g id="MJX-${equation}-${name}"><path d="${d}"></path></g><use href="#MJX-${equation}-${name}"></use>`;
	const { html, removed } = run(
		page(
			svg(
				`${glyph(1, 'NCM-A', 'M0 0H10V10z')}${glyph(2, 'NCM-A', 'M0 0H10V10z')}${glyph(1, 'NCM-B', 'M1 1H8V8z')}`,
			),
		),
	);
	assert.equal(removed, 1);
	assert.equal(html.match(/id="mjx0"/g)?.length, 1);
	assert.equal(html.match(/id="mjx1"/g)?.length, 1);
	assert.equal(html.match(/href="#mjx0"/g)?.length, 2);
	assert.equal(html.match(/href="#mjx1"/g)?.length, 1);
	assert.match(html, /h10v10z/);
	assert.match(html, /h7v7z/);
});

test('shares MathJax glyph groups and leaves the surrounding HTML in place', () => {
	const glyph = (equation: number) =>
		`<defs><path id="MJX-${equation}-NCM-I-1D452" d="M124 129H140V140z"></path></defs><use xlink:href="#MJX-${equation}-NCM-I-1D452"></use>`;
	const { html, removed } = run(
		page(`<div class="math">${svg(glyph(1))}</div><p>and</p><div class="math">${svg(glyph(4))}</div>`),
	);
	assert.equal(removed, 1);
	assert.equal(html.match(/id="mjx0"/g)?.length, 1);
	assert.match(html, /<path id="mjx0" d="M124 129h16v11z">/);
	assert.equal(html.match(/href="#mjx0"/g)?.length, 2);
	assert.match(html, /<div class="math">/);
	assert.match(html, /<p>and<\/p>/);
	const again = run(html);
	assert.equal(again.removed, undefined);
	assert.equal(again.html, html);
});

test('removes an empty defs after the glyph group is purged', () => {
	const glyph = (equation: number) =>
		`<defs><path id="MJX-${equation}-NCM-N-28" d="M1 1H4V4z"></path></defs><use href="#MJX-${equation}-NCM-N-28"></use>`;
	const { html } = run(page(`${svg(glyph(1))}${svg(glyph(2))}`));
	assert.equal(html.match(/<defs>/g)?.length, 1);
	assert.equal(html.match(/href="#mjx0"/g)?.length, 2);
});

test('formula SVGs keep one copy of a repeated glyph and stay paintable', async () => {
	const first = await renderTex('e(t)', false);
	const second = await renderTex('t', false);
	const sum = await renderTex('\\sum_{n=1}^{\\infty} \\frac{1}{n^2}', true);
	const before = first.length + second.length + sum.length;
	const { html } = run(page(first + second + sum));
	assert.match(first, /id="MJX-\d+-NCM-/);
	assert.doesNotMatch(first, /mjx-container/);
	assert.doesNotMatch(html, /mjx-container/);
	assert.ok(html.length < before, `expected a smaller document, ${html.length} >= ${before}`);

	const ids = new Set([...html.matchAll(/\bid="(mjx[^"]+)"/g)].map((match) => match[1]));
	for (const href of html.matchAll(/\bhref="#(mjx[^"]+)"/g)) {
		assert.ok(ids.has(href[1]), href[1]);
	}
	const svgs = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/g)].map((match) => match[0]);
	assert.equal(svgs.length, 3);
	assert.doesNotMatch(svgs[1], /<path\b/);
	assert.match(svgs[1], /<use\b[^>]*href="#mjx[^"]+"/);
	assert.match(html, /fill="currentColor"/);
	assert.match(html, /<title>e\(t\)<\/title>/);
	assert.doesNotMatch(html, /<title>e of t<\/title>/);
	assert.match(html, /aria-label="e of t"/);
	assert.match(html, /aria-roledescription="math"/);
	assert.match(html, /aria-braillelabel="[^"]+"/);
	assert.match(html, /aria-brailleroledescription="/);
	assert.match(html, /<text[^>]*class="math-source"[^>]*>e\(t\)<\/text>/);
	assert.equal(html.match(/viewBox="/g)?.length, 3);
	assert.doesNotMatch(html, /data-latex|data-mml-node|xlink:href/);
	assert.match(html, /matrix\(\.7 0 0 -\.7 /);
	assert.doesNotMatch(html, /0\.707|2\.705|\.561/);
	assert.doesNotMatch(html, /\d\.\d{2,}/);
});
