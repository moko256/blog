import assert from 'node:assert/strict';
import { test } from 'vitest';
import { markdownToHtml } from 'satteri';
import config from '../astro.config.mjs';

function footnoteOptions() {
	const gfm = config.markdown?.processor?.options?.features?.gfm;
	assert.equal(typeof gfm, 'object');
	assert.equal(typeof gfm.footnotes, 'object');
	return gfm.footnotes;
}

function html(source) {
	const { html } = markdownToHtml(source, {
		features: {
			gfm: { footnotes: footnoteOptions() },
			smartPunctuation: false,
		},
		mdastPlugins: config.markdown.processor.options.mdastPlugins,
	});
	return html;
}

test('renders Japanese footnote labels from the Markdown processor config', () => {
	assert.deepEqual(footnoteOptions(), {
		backContent: '↩',
		backLabel: '参照{reference}に戻る',
		label: '脚注',
	});

	const rendered = html('Hello[^1] and again[^1].\n\n[^1]: Note text\n');
	assert.match(rendered, /<h2 class="sr-only" id="footnote-label">脚注<\/h2>/);
	assert.match(rendered, /aria-label="参照1に戻る"/);
	assert.match(rendered, /aria-label="参照1-2に戻る"/);
	assert.match(rendered, /data-footnote-backref="" aria-label="参照1に戻る" class="data-footnote-backref">↩<\/a>/);
	assert.match(rendered, /↩<sup>2<\/sup>/);
	assert.equal(rendered.includes('Footnotes'), false);
	assert.equal(rendered.includes('Back to reference'), false);
});

test('keeps other GFM features when footnotes are localized', () => {
	const rendered = html('| A | B |\n| - | - |\n| 1 | 2 |\n');
	assert.match(rendered, /<table>/);
	assert.match(rendered, /<th>A<\/th>/);
});
