import assert from 'node:assert/strict';
import { test } from 'vitest';
import { parseHtmlDocument, stringifyHtmlDocument } from './html-hast.mjs';
import { applyPlugins, finalizePlugins, instantiatePlugins } from './html-plugins.mjs';

test('instantiates each plugin once and awaits transformers in order', async () => {
	const order = [];
	let constructed = 0;

	function bodyOf(tree) {
		const html = tree.children.find((node) => node.type === 'element' && node.tagName === 'html');
		return html?.children.find((node) => node.type === 'element' && node.tagName === 'body');
	}

	function first() {
		constructed += 1;
		return async (tree) => {
			order.push('first');
			bodyOf(tree)?.children.push({ type: 'comment', value: 'first' });
		};
	}

	function second(options) {
		constructed += 1;
		assert.equal(options.mark, 'second');
		const transform = (tree) => {
			order.push('second');
			bodyOf(tree)?.children.push({ type: 'comment', value: options.mark });
		};
		transform.finalize = async () => {
			order.push('finalize');
		};
		return transform;
	}

	const transformers = instantiatePlugins([first, [second, { mark: 'second' }]]);
	assert.equal(constructed, 2);

	const tree = parseHtmlDocument('<p>a</p>');
	await applyPlugins(tree, { path: 'page.html', cwd: '.', data: {} }, transformers);
	await applyPlugins(parseHtmlDocument('<p>b</p>'), { path: 'other.html', cwd: '.', data: {} }, transformers);
	assert.deepEqual(order, ['first', 'second', 'first', 'second']);
	assert.match(stringifyHtmlDocument(tree), /<!--first--><!--second-->/);

	await finalizePlugins(transformers);
	assert.deepEqual(order.at(-1), 'finalize');
	assert.equal(constructed, 2);
});
