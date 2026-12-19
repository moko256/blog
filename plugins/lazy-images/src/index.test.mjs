import assert from 'node:assert/strict';
import { test } from 'vitest';
import { defineHastPlugin, markdownToHtml, mdxToJs } from 'satteri';
import { lazyImages } from './index.ts';

function html(source, plugins = [lazyImages()]) {
	const { html } = markdownToHtml(source, {
		features: { gfm: true, smartPunctuation: false },
		hastPlugins: plugins,
	});
	return html;
}

function mdx(source) {
	return mdxToJs(source, {
		hastPlugins: [lazyImages()],
	}).code;
}

const setEagerLoading = defineHastPlugin({
	name: 'set-eager-loading',
	element: {
		filter: ['img'],
		visit(node, ctx) {
			ctx.setProperty(node, 'loading', 'eager');
		},
	},
});

test('adds loading="lazy" to images generated from Markdown', () => {
	assert.equal(
		html('![blog placeholder](./blog-placeholder-about.jpg)'),
		'<p><img src="./blog-placeholder-about.jpg" alt="blog placeholder" loading="lazy"></p>\n',
	);
});

test('marks every Markdown image and leaves other markup unchanged', () => {
	assert.equal(
		html('![one](./one.jpg)\n\nA [link](./page).\n\n![two](./two.jpg)'),
		'<p><img src="./one.jpg" alt="one" loading="lazy"></p>\n<p>A <a href="./page">link</a>.</p>\n<p><img src="./two.jpg" alt="two" loading="lazy"></p>\n',
	);
});

test('does not overwrite an existing loading attribute', () => {
	assert.equal(
		html('![keep eager](./eager.jpg)', [setEagerLoading, lazyImages()]),
		'<p><img src="./eager.jpg" alt="keep eager" loading="eager"></p>\n',
	);
	assert.equal(
		html('![already lazy](./lazy.jpg)', [
			defineHastPlugin({
				name: 'set-lazy-loading',
				element: {
					filter: ['img'],
					visit(node, ctx) {
						ctx.setProperty(node, 'loading', 'lazy');
					},
				},
			}),
			lazyImages(),
		]),
		'<p><img src="./lazy.jpg" alt="already lazy" loading="lazy"></p>\n',
	);
});

test('leaves raw HTML images in Markdown unchanged', () => {
	assert.equal(
		html('<img src="./raw.jpg" alt="raw">\n\n![md](./md.jpg)'),
		'<img src="./raw.jpg" alt="raw">\n<p><img src="./md.jpg" alt="md" loading="lazy"></p>\n',
	);
});

test('marks Markdown images in MDX and leaves JSX images alone', () => {
	const code = mdx('![md](./md.jpg)\n\n<img src="./jsx.jpg" alt="jsx" />\n\n<Image src={photo} alt="component" />\n');
	assert.match(code, /_components\.img,\s*\{\s*src: "\.\/md\.jpg",\s*alt: "md",\s*loading: "lazy"/);
	assert.match(code, /_jsx\("img", \{\s*src: "\.\/jsx\.jpg",\s*alt: "jsx"\s*\}\)/);
	assert.doesNotMatch(code, /_jsx\("img", \{[^}]*loading:/);
	assert.match(code, /_jsx\(Image, \{\s*src: photo,\s*alt: "component"\s*\}\)/);
	assert.doesNotMatch(code, /_jsx\(Image, \{[^}]*loading:/);
});
