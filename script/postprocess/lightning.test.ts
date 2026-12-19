import assert from 'node:assert/strict';
import browserslist from 'browserslist';
import { browserslistToTargets, transform } from 'lightningcss';
import { test } from 'vitest';
import { lightningBrowserslistQuery, lightningTargets, transformCss } from './lightning.ts';

test('resolves LightningCSS targets from browserslist baseline widely available', () => {
	assert.equal(lightningBrowserslistQuery, 'baseline widely available');
	assert.deepEqual(lightningTargets, browserslistToTargets(browserslist('baseline widely available')));
});

test('minifies css with those targets', () => {
	const source =
		'.btn { -webkit-transition: background 200ms; -moz-transition: background 200ms; transition: background 200ms; color: rgb(255, 0, 0); }';
	const expected = transform({
		filename: 'style.css',
		code: Buffer.from(source),
		minify: true,
		targets: browserslistToTargets(browserslist('baseline widely available')),
	}).code.toString();

	assert.equal(transformCss(source), expected);
	assert.equal(transformCss(source), '.btn{color:red;transition:background .2s}');
	assert.doesNotMatch(transformCss(source), /-webkit-|-moz-|rgb\(/);
});

test('keeps unused vendor prefixes when targets are omitted', () => {
	const source = '.btn { -webkit-transition: background 200ms; transition: background 200ms; }';
	const withoutTargets = transform({
		filename: 'style.css',
		code: Buffer.from(source),
		minify: true,
	}).code.toString();
	assert.match(withoutTargets, /-webkit-transition/);
	assert.doesNotMatch(transformCss(source), /-webkit-transition/);
});
