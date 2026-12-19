import assert from 'node:assert/strict';
import { test } from 'vitest';
import { mathAccessibility } from './accessibility.ts';
import { unwrapMathjax } from './unwrap-mathjax.ts';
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
					className: ['MathJax'],
					jax: 'SVG',
					display: 'true',
					dataSemanticSpeechNone: 'one half',
					dataSemanticBraille: '⠼⠁⠌⠆',
				},
				children: [
					{
						type: 'element',
						tagName: 'svg',
						properties: { role: 'img', style: 'vertical-align: -0.5ex;' },
						children: [
							{
								type: 'element',
								tagName: 'title',
								properties: {},
								children: [{ type: 'text', value: '\\frac{1}{2}' }],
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

test('lifts the svg out of mjx-container and keeps its attributes', async () => {
	const tree = formula();
	const transformers = instantiatePlugins([unwrapMathjax]);
	await applyPlugins(tree, file('\\frac{1}{2}'), transformers);
	const html = stringifyHtmlDocument(tree);
	assert.equal(tree.children[0]?.tagName, 'svg');
	assert.doesNotMatch(html, /mjx-container|class="MathJax"|jax="SVG"/);
	assert.match(html, /<svg[^>]*style="vertical-align: -0\.5ex;"/);
	assert.match(html, /<title>\\frac\{1\}\{2\}<\/title>/);
});

test('keeps speech copied off the wrapper, then drops the wrapper', async () => {
	const tree = formula();
	const transformers = instantiatePlugins([mathAccessibility, unwrapMathjax]);
	await applyPlugins(tree, file('\\frac{1}{2}'), transformers);
	const html = stringifyHtmlDocument(tree);
	assert.doesNotMatch(html, /mjx-container/);
	assert.match(html, /aria-label="one half"/);
	assert.match(html, /aria-braillelabel="⠼⠁⠌⠆"/);
	assert.match(html, /aria-roledescription="math"/);
	assert.doesNotMatch(html, /data-semantic/);
	assert.doesNotMatch(html, /<title[\s>]/);
});

test('leaves a formula that is already only an svg', async () => {
	const tree = formula();
	tree.children = tree.children[0].children;
	const before = stringifyHtmlDocument(tree);
	const transformers = instantiatePlugins([unwrapMathjax]);
	await applyPlugins(tree, file('\\frac{1}{2}'), transformers);
	assert.equal(stringifyHtmlDocument(tree), before);
});
