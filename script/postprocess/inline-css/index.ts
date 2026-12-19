import { access, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { PurgeCSS } from 'purgecss';
import type { Element } from 'hast';
import { formatChange } from '../format-change.ts';
import { stringifyHtmlDocument } from '../html.ts';
import type { HtmlPluginTransformer } from '../plugins.ts';
import { purgeInlineStyleAttributes } from './purge-style-attributes.ts';
import { joinCss, styleElementFromCss, stylesheetLinkGroupsIn, stylesheetLinksIn } from './stylesheets.ts';

function cssPathForHref(href: string, dist: string): string {
	const filename = path.basename(new URL(href, 'https://local.invalid').pathname);
	return path.join(dist, '_astro', filename);
}

/**
 * Merge stylesheet `<link>` tags that share a hierarchy into one CSS string,
 * purge that CSS, then write it back as a single `<style>`. Link order is the
 * merge order. Repeated `style` attributes are then folded into shared classes.
 * CSS files are removed in `finalize`, after every page has been processed.
 *
 * Attribute-style merging stays in `mergeAttributeStyles`, which runs after
 * this plugin so the written `<style>` is one hierarchy.
 */
export function inlineCss({ dist, repoRoot }: { dist: string; repoRoot: string }): HtmlPluginTransformer {
	const usedCss = new Map<string, number>();
	let stylesheetCount = 0;
	let inlinedBytes = 0;
	let styleAttrBefore = 0;
	let styleAttrAfter = 0;

	const transform: HtmlPluginTransformer = async (tree, file) => {
		const relativeHtml = path.relative(file.cwd, file.path);
		const links = stylesheetLinksIn(tree);
		if (links.length === 0) {
			console.log(`${relativeHtml}  no stylesheet`);
			return;
		}

		const purgeContent = stringifyHtmlDocument(tree);
		const groups = stylesheetLinkGroupsIn(tree);
		// Later groups first: removing a link would otherwise shift the stored
		// index of a group that shares the same parent.
		for (const group of [...groups].reverse()) {
			const parts: string[] = [];
			let cssBefore = 0;
			const names: string[] = [];
			for (const link of group) {
				const cssPath = cssPathForHref(link.href, dist);
				try {
					await access(cssPath);
				} catch {
					throw new Error(
						`${relativeHtml} links ${link.href}, but ${path.relative(repoRoot, cssPath)} is missing. build.inlineStylesheets must be "never".`,
					);
				}
				const css = await readFile(cssPath, 'utf8');
				const bytes = Buffer.byteLength(css);
				usedCss.set(cssPath, bytes);
				cssBefore += bytes;
				parts.push(css);
				names.push(path.relative(dist, cssPath));
				stylesheetCount += 1;
			}

			const css = joinCss(parts);
			const [result] = await new PurgeCSS().purge({
				content: [{ raw: purgeContent, extension: 'html' }],
				css: [{ raw: css }],
				rejected: true,
			});
			const purged = result!.css ?? '';
			const cssAfter = Buffer.byteLength(purged);
			inlinedBytes += cssAfter;

			const first = group[0]!;
			(first.parent.children as Element[])[first.index] = styleElementFromCss(purged);
			for (let i = group.length - 1; i >= 1; i -= 1) {
				const extra = group[i]!;
				extra.parent.children.splice(extra.index, 1);
			}

			const rejected = result!.rejected?.length ?? 0;
			console.log(
				`${relativeHtml}  ${names.join('+')}  ${formatChange(cssBefore, cssAfter)}  rejected ${rejected}`,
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
	};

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
