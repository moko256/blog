import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatChange } from './lib/format-change.mjs';
import { parseHtmlDocument, stringifyHtmlDocument } from './lib/html-hast.mjs';
import { applyPlugins, finalizePlugins, instantiatePlugins } from './lib/html-plugins.mjs';
import { inlineCss } from './lib/inline-css.mjs';
import { mergeAttributeStyles } from './lib/merge-attribute-styles.mjs';
import { optimizeMathjaxSvg } from './lib/optimize-mathjax-svg.mjs';
import { shortenClassNames } from './lib/shorten-class-names.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.resolve(repoRoot, process.argv[2] ?? 'dist');

/**
 * Astro `rehypePlugins` shape: a plugin, or `[plugin, options]`.
 * Each plugin returns `(tree, file) => void | Promise<void>`.
 */
const plugins = [optimizeMathjaxSvg, [inlineCss, { dist, repoRoot }], mergeAttributeStyles, shortenClassNames];

async function htmlFilesUnder(dir) {
	const found = [];
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) found.push(...(await htmlFilesUnder(full)));
		else if (entry.name.endsWith('.html')) found.push(full);
	}
	return found.sort();
}

const transformers = instantiatePlugins(plugins);
const htmlFiles = await htmlFilesUnder(dist);
let htmlBefore = 0;
let htmlAfter = 0;

if (process.env.GITHUB_ACTIONS === 'true') console.log('::group::Postprocess HTML');
console.log('Postprocess HTML');

for (const htmlPath of htmlFiles) {
	const original = await readFile(htmlPath, 'utf8');
	const tree = parseHtmlDocument(original);
	const file = { path: htmlPath, cwd: dist, data: {} };
	await applyPlugins(tree, file, transformers);
	if (!file.data.changed) continue;

	const html = stringifyHtmlDocument(tree);
	await writeFile(htmlPath, html);
	const beforeBytes = Buffer.byteLength(original);
	const afterBytes = Buffer.byteLength(html);
	htmlBefore += beforeBytes;
	htmlAfter += afterBytes;
	console.log(`${path.relative(dist, htmlPath)}  html  ${formatChange(beforeBytes, afterBytes)}`);
}

await finalizePlugins(transformers);
console.log(`html                  ${formatChange(htmlBefore, htmlAfter)}`);
if (process.env.GITHUB_ACTIONS === 'true') console.log('::endgroup::');
