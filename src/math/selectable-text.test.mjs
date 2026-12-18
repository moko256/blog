import assert from 'node:assert/strict';
import { test } from 'vitest';
import { mathAccessibility } from './accessibility.ts';
import { MATH_SOURCE_CLASS, selectableMathText } from './selectable-text.ts';
import { applyPlugins, instantiatePlugins } from '../../script/postprocess/plugins.ts';
import { stringifyHtmlDocument } from '../../script/postprocess/html.ts';

function formula() {
	return {
		type: 'root',
		children: [
			{
				type: 'element',
				tagName: 'mjx-container',
						properties: {
							dataSemanticSpeechNone: 'one half',
							dataSemanticBraille: '⠼⠁⠌⠆',
						},
				children: [
					{
						type: 'element',
						tagName: 'svg',
						properties: { role: 'img', dataMmlNode: 'math' },
						children: [
							{
								type: 'element',
								tagName: 'title',
								properties: {},
								children: [{ type: 'text', value: '\\frac{1}{2}' }],
							},
							{
								type: 'element',
								tagName: 'path',
								properties: { id: 'MJX-4-NCM-N-31', dataC: '31', d: 'M0 0' },
								children: [],
							},
						],
					},
				],
			},
		],
	};
}

function file(tex) {
	return { path: 'math.svg', cwd: '', data: { tex } };
}

test('copies MathJax speech and braille onto aria attributes and keeps TeX in the title', async () => {
	const tree = formula();
	const transformers = instantiatePlugins([mathAccessibility]);
	await applyPlugins(tree, file('\\frac{1}{2}'), transformers);
	const html = stringifyHtmlDocument(tree);
	assert.match(html, /aria-label="one half"/);
	assert.match(html, /aria-braillelabel="⠼⠁⠌⠆"/);
	assert.match(html, /aria-roledescription="math"/);
	assert.match(html, /aria-brailleroledescription="⠀"/);
	assert.match(html, /<title>\\frac\{1\}\{2\}<\/title>/);
	assert.doesNotMatch(html, /<title>one half<\/title>/);
	assert.doesNotMatch(html, /data-semantic|data-mml-node|data-c=/);
	assert.match(html, /id="MJX-4-NCM-N-31"/);
	assert.match(html, /d="M0 0"/);
});

test('falls back to the TeX source when speech is missing', async () => {
	const tree = formula();
	delete tree.children[0].properties.dataSemanticSpeechNone;
	delete tree.children[0].properties.dataSemanticBraille;
	const svg = tree.children[0].children[0];
	svg.children = svg.children.filter((child) => child.tagName !== 'title');
	const transformers = instantiatePlugins([mathAccessibility]);
	await applyPlugins(tree, file('E=mc^2'), transformers);
	const html = stringifyHtmlDocument(tree);
	assert.match(html, /<title>E=mc\^2<\/title>/);
	assert.match(html, /aria-label="E=mc\^2"/);
	assert.match(html, /aria-roledescription="math"/);
	assert.doesNotMatch(html, /aria-braillelabel/);
});

test('appends one transparent text node with the TeX source', async () => {
	const tree = formula();
	const transformers = instantiatePlugins([mathAccessibility, selectableMathText]);
	const input = file('a < b & c');
	await applyPlugins(tree, input, transformers);
	await applyPlugins(tree, input, transformers);
	const svg = tree.children[0].children[0];
	const text = svg.children.find((child) => child.type === 'element' && child.tagName === 'text');
	const title = svg.children.find((child) => child.type === 'element' && child.tagName === 'title');
	assert.equal(text?.children[0]?.value, 'a < b & c');
	assert.equal(title?.children[0]?.value, 'a < b & c');
	const html = stringifyHtmlDocument(tree);
	const texts = html.match(/<text\b[^>]*>[\s\S]*?<\/text>/g) ?? [];
	assert.equal(texts.length, 1);
	assert.match(texts[0], new RegExp(`class="${MATH_SOURCE_CLASS}"`));
	assert.match(texts[0], /aria-hidden="true"/);
	assert.doesNotMatch(texts[0], />a < b/);
	assert.match(html, /<title>a &#x3C; b &#x26; c<\/title>/);
	assert.doesNotMatch(html, /<title>one half<\/title>/);
	assert.match(html, /aria-label="one half"/);
	assert.match(html, /aria-braillelabel="⠼⠁⠌⠆"/);
});

test('stretches the source across the formula viewBox', async () => {
	const tree = formula();
	tree.children[0].children[0].properties.viewBox = '0 -10 200 40';
	const transformers = instantiatePlugins([selectableMathText]);
	await applyPlugins(tree, file('E=mc^2'), transformers);
	const html = stringifyHtmlDocument(tree);
	assert.match(html, /<text[^>]*x="0"/);
	assert.match(html, /y="30"/);
	assert.match(html, /textLength="200"/);
	assert.match(html, /lengthAdjust="spacingAndGlyphs"/);
	assert.match(html, /font-size="40"/);
});
