import { access, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { PurgeCSS } from 'purgecss';
import { formatChange } from './format-change.mjs';
import {
	stringifyHtmlDocument,
	styleElementFromCss,
	stylesheetLinksIn,
} from './html-hast.mjs';
import { purgeInlineStyleAttributes } from './purge-style-attributes.mjs';

/**
 * @param {string} href
 * @param {string} dist
 * @returns {string}
 */
function cssPathForHref(href, dist) {
	const filename = path.basename(new URL(href, 'https://local.invalid').pathname);
	return path.join(dist, '_astro', filename);
}

/**
 * Purge each linked stylesheet, inline what remains, then fold repeated
 * `style` attributes into shared classes. CSS files are removed in `finalize`,
 * after every page has been processed.
 *
 * @param {{ dist: string, repoRoot: string }} options
 */
export function inlineCss({ dist, repoRoot }) {
	/** @type {Map<string, number>} */
	const usedCss = new Map();
	let stylesheetCount = 0;
	let inlinedBytes = 0;
	let styleAttrBefore = 0;
	let styleAttrAfter = 0;

	/**
	 * @param {import('hast').Root} tree
	 * @param {{ path: string, cwd: string, data: Record<string, unknown> }} file
	 */
	async function transform(tree, file) {
		const relativeHtml = path.relative(file.cwd, file.path);
		const links = stylesheetLinksIn(tree);
		if (links.length === 0) {
			console.log(`${relativeHtml}  no stylesheet`);
			return;
		}

		const purgeContent = stringifyHtmlDocument(tree);
		for (const link of links) {
			const cssPath = cssPathForHref(link.href, dist);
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

		file.data.changed = true;
	}

	transform.finalize = async () => {
		if (stylesheetCount === 0) {
			throw new Error(
				'No stylesheets were linked from dist HTML. build.inlineStylesheets must be "never".',
			);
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
	};

	return transform;
}
