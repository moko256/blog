import { access, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PurgeCSS } from 'purgecss';
import {
	parseHtmlDocument,
	stringifyHtmlDocument,
	styleElementFromCss,
	stylesheetLinksIn,
} from './lib/html-hast.mjs';
import { purgeDuplicateSvgGroups } from './lib/purge-duplicate-groups.mjs';
import { purgeInlineStyleAttributes } from './lib/purge-style-attributes.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.resolve(repoRoot, process.argv[2] ?? 'dist');

function formatChange(before, after) {
	const delta = after - before;
	const percent = before === 0 ? 0 : (100 * delta) / before;
	const sign = delta < 0 ? '' : '+';
	return `${String(before).padStart(7)} -> ${String(after).padStart(7)}  ${sign}${delta} (${sign}${percent.toFixed(2)}%)`;
}

async function htmlFilesUnder(dir) {
	const found = [];
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) found.push(...(await htmlFilesUnder(full)));
		else if (entry.name.endsWith('.html')) found.push(full);
	}
	return found.sort();
}

function cssPathForHref(href) {
	const filename = path.basename(new URL(href, 'https://local.invalid').pathname);
	return path.join(dist, '_astro', filename);
}

const htmlFiles = await htmlFilesUnder(dist);
const usedCss = new Map();
let stylesheetCount = 0;
let inlinedBytes = 0;
let htmlBefore = 0;
let htmlAfter = 0;
let styleAttrBefore = 0;
let styleAttrAfter = 0;

if (process.env.GITHUB_ACTIONS === 'true') console.log('::group::PurgeCSS');
console.log('PurgeCSS: purge each page, inline the result, then remove the CSS files');

for (const htmlPath of htmlFiles) {
	const original = await readFile(htmlPath, 'utf8');
	const tree = parseHtmlDocument(original);
	const svgGroups = purgeDuplicateSvgGroups(tree);
	if (svgGroups.removed > 0) {
		console.log(`${path.relative(dist, htmlPath)}  svg groups  removed ${svgGroups.removed}`);
	}
	const links = stylesheetLinksIn(tree);
	const relativeHtml = path.relative(dist, htmlPath);

	if (links.length === 0) {
		if (svgGroups.removed > 0) {
			const html = stringifyHtmlDocument(tree);
			await writeFile(htmlPath, html);
			console.log(
				`${relativeHtml}  svg  ${formatChange(Buffer.byteLength(original), Buffer.byteLength(html))}`,
			);
		} else {
			console.log(`${relativeHtml}  no stylesheet`);
		}
		continue;
	}

	const purgeContent = stringifyHtmlDocument(tree);

	for (const link of links) {
		const cssPath = cssPathForHref(link.href);
		try {
			await access(cssPath);
		} catch {
			throw new Error(
				`${relativeHtml} links ${link.href}, but ${path.relative(repoRoot, cssPath)} is missing. build.inlineStylesheets must be "never".`,
			);
		}
		const css = await readFile(cssPath, 'utf8');
		const cssBefore = Buffer.byteLength(css);
		usedCss.set(cssPath, cssBefore);
		const [result] = await new PurgeCSS().purge({
			content: [{ raw: purgeContent, extension: 'html' }],
			css: [{ raw: css }],
			rejected: true,
		});
		const purged = result.css ?? '';
		const cssAfter = Buffer.byteLength(purged);
		inlinedBytes += cssAfter;
		stylesheetCount += 1;
		link.parent.children[link.index] = styleElementFromCss(purged);
		const rejected = result.rejected?.length ?? 0;
		console.log(
			`${relativeHtml}  ${path.relative(dist, cssPath)}  ${formatChange(cssBefore, cssAfter)}  rejected ${rejected}`,
		);
	}

	const styleAttrResult = await purgeInlineStyleAttributes(tree);
	if (styleAttrResult) {
		styleAttrBefore += styleAttrResult.styleAttrBytesBefore;
		styleAttrAfter += styleAttrResult.styleAttrBytesAfter;
		console.log(
			`${relativeHtml}  style attributes  ${formatChange(styleAttrResult.styleAttrBytesBefore, styleAttrResult.styleAttrBytesAfter)}  occurrences ${styleAttrResult.occurrences}  unique ${styleAttrResult.uniqueStyles}  rejected ${styleAttrResult.rejected}`,
		);
	}

	const html = stringifyHtmlDocument(tree);
	await writeFile(htmlPath, html);
	const beforeBytes = Buffer.byteLength(original);
	const afterBytes = Buffer.byteLength(html);
	htmlBefore += beforeBytes;
	htmlAfter += afterBytes;
	console.log(`${relativeHtml}  html  ${formatChange(beforeBytes, afterBytes)}`);
}

if (stylesheetCount === 0) {
	throw new Error('No stylesheets were linked from dist HTML. build.inlineStylesheets must be "never".');
}

let cssBefore = 0;
for (const [cssPath, bytes] of usedCss) {
	cssBefore += bytes;
	await unlink(cssPath);
	console.log(`removed ${path.relative(dist, cssPath)}`);
}

console.log(`shared css -> inlined  ${formatChange(cssBefore, inlinedBytes)}`);
if (styleAttrBefore > 0) {
	console.log(`style attributes        ${formatChange(styleAttrBefore, styleAttrAfter)}`);
}
console.log(`html                  ${formatChange(htmlBefore, htmlAfter)}`);
if (process.env.GITHUB_ACTIONS === 'true') console.log('::endgroup::');