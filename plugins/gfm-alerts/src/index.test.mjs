import assert from 'node:assert/strict';
import { test } from 'vitest';
import { markdownToHtml } from 'satteri';
import { gfmAlerts } from './index.ts';

function html(source) {
	const { html } = markdownToHtml(source, {
		features: { gfm: true, smartPunctuation: false },
		mdastPlugins: [gfmAlerts()],
	});
	return html;
}

test('adds a kind class and replaces the marker with a title', () => {
	assert.equal(
		html('> [!IMPORTANT]\n> Key point'),
		'<blockquote class="gfm-alert-important">\n<p class="gfm-alert-title">Important</p>\n<p>Key point</p>\n</blockquote>\n',
	);
});

test('accepts any case and keeps later paragraphs, lists, and inline markup', () => {
	assert.equal(
		html('> [!warning]\n> first\n>\n> second'),
		'<blockquote class="gfm-alert-warning">\n<p class="gfm-alert-title">Warning</p>\n<p>first</p>\n<p>second</p>\n</blockquote>\n',
	);
	assert.equal(
		html('> [!TIP]\n> - one\n> - two'),
		'<blockquote class="gfm-alert-tip">\n<p class="gfm-alert-title">Tip</p>\n<ul>\n<li>one</li>\n<li>two</li>\n</ul>\n</blockquote>\n',
	);
	assert.equal(
		html('> [!CAUTION]\n> **bold** and `code`'),
		'<blockquote class="gfm-alert-caution">\n<p class="gfm-alert-title">Caution</p>\n<p><strong>bold</strong> and <code>code</code></p>\n</blockquote>\n',
	);
});

test('drops the line break after the marker', () => {
	assert.equal(
		html('> [!NOTE]  \n> hello'),
		'<blockquote class="gfm-alert-note">\n<p class="gfm-alert-title">Note</p>\n<p>hello</p>\n</blockquote>\n',
	);
});

test('renders a title alone when the blockquote is only a marker', () => {
	assert.equal(
		html('> [!NOTE]'),
		'<blockquote class="gfm-alert-note">\n<p class="gfm-alert-title">Note</p>\n</blockquote>\n',
	);
});

test('leaves ordinary blockquotes and same-line markers unchanged', () => {
	assert.equal(html('> quote'), '<blockquote>\n<p>quote</p>\n</blockquote>\n');
	assert.equal(
		html('> [!NOTE] extra\n> body'),
		'<blockquote>\n<p>[!NOTE] extra\nbody</p>\n</blockquote>\n',
	);
	assert.equal(
		html('> [!CUSTOM]\n> no'),
		'<blockquote>\n<p>[!CUSTOM]\nno</p>\n</blockquote>\n',
	);
});

test('transforms a nested alert without dropping the outer one', () => {
	assert.equal(
		html('> [!NOTE]\n> outer\n>\n> > [!WARNING]\n> > inner'),
		'<blockquote class="gfm-alert-note">\n<p class="gfm-alert-title">Note</p>\n<p>outer</p>\n<blockquote class="gfm-alert-warning">\n<p class="gfm-alert-title">Warning</p>\n<p>inner</p>\n</blockquote>\n</blockquote>\n',
	);
});
