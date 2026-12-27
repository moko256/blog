import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatChange } from './format-change.ts';
import { parseHtmlDocument, stringifyHtmlDocument } from './html.ts';
import { inlineCss } from './inline-css/index.ts';
import { mergeAttributeStyles } from './merge-attribute-styles/index.ts';
import { optimizeMathjaxSvg } from './optimize-mathjax-svg/index.ts';
import { applyPlugins, finalizePlugins, instantiatePlugins, type HtmlFile, type HtmlPluginEntry } from './plugins.ts';
import { optimizeShikiSpans } from './optimize-shiki-spans/index.ts';
import { shortenClassNames } from './shorten-class-names/index.ts';
import { shortenCssVariables } from './shorten-css-variables/index.ts';

// script/postprocess/index.ts sits two directories below the repository root.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = path.resolve(repoRoot, process.argv[2] ?? 'dist');

/**
 * Astro `rehypePlugins` shape: a plugin, or `[plugin, options]`.
 * Each plugin returns `(tree, file) => void | Promise<void>`.
 */
const plugins: HtmlPluginEntry[] = [
	optimizeMathjaxSvg,
	mergeAttributeStyles,
	[inlineCss, { dist, repoRoot }],
	shortenCssVariables,
	shortenClassNames,
	optimizeShikiSpans,
];

async function htmlFilesUnder(dir: string): Promise<string[]> {
	const found: string[] = [];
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
	const file: HtmlFile = { path: htmlPath, cwd: dist, data: {} };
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
