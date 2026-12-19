import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, vi } from 'vitest';
import type { HtmlFile } from '../plugins.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from '../html.ts';

vi.mock('./purge.ts', () => ({
	purgeCss: async (css: string) => ({ css, rejected: 0 }),
}));

const { inlineCss } = await import('./index.ts');

test('inlining keeps unused css when PurgeCSS is not applied to the merged stylesheet', async () => {
	const dist = await mkdtemp(path.join(tmpdir(), 'inline-css-'));
	await mkdir(path.join(dist, '_astro'));
	await writeFile(path.join(dist, '_astro', 'a.css'), '.used{color:red}.gone{color:black}');
	await writeFile(path.join(dist, '_astro', 'b.css'), '.keep{margin:0}');

	const tree = parseHtmlDocument(
		'<!doctype html><html><head><link rel="stylesheet" href="/blog/_astro/a.css"><link rel="stylesheet" href="/blog/_astro/b.css"></head><body><p class="used keep">x</p></body></html>',
	);
	const file: HtmlFile = { path: path.join(dist, 'page.html'), cwd: dist, data: {} };
	await inlineCss({ dist, repoRoot: dist })(tree, file);
	const html = stringifyHtmlDocument(tree);

	assert.equal(html.match(/<style>/g)?.length, 1);
	assert.doesNotMatch(html, /rel="stylesheet"/);
	assert.match(html, /\.used\{color:red\}/);
	assert.match(html, /\.gone\{color:black\}/);
	assert.match(html, /\.keep\{margin:0\}/);
});
