import path from 'node:path';
import { toHtml } from 'hast-util-to-html';
import { visit } from 'unist-util-visit';
import type { Element } from 'hast';
import { formatChange } from '../format-change.ts';
import type { HtmlPluginTransformer } from '../plugins.ts';
import { purgeDuplicateGroups, referencesMathJaxGlyph, shareMathGlyphGroups } from './glyphs.ts';
import { optimizeSvgMarkup, svgFromMarkup } from './svgo.ts';

/**
 * Share identical MathJax glyph groups, then compress each formula svg.
 * Other svgs on the page are left alone. Call it to get a transformer;
 * the transformer may be async.
 */
export function optimizeMathjaxSvg(): HtmlPluginTransformer {
	return function optimizeMathjaxSvgTransformer(tree, file) {
		const formulas: { node: Element; index: number; parent: { children: Element[] } }[] = [];
		visit(tree, 'element', (node, index, parent) => {
			if (node.tagName !== 'svg' || !parent || index === undefined) return;
			if (!referencesMathJaxGlyph(node)) return;
			formulas.push({ node, index, parent: parent as { children: Element[] } });
		});
		if (formulas.length === 0) return;

		for (const formula of formulas) shareMathGlyphGroups(formula.node);
		const removed = purgeDuplicateGroups(formulas.map((formula) => formula.node));

		let before = 0;
		let after = 0;
		for (const formula of formulas) {
			const markup = toHtml(formula.node);
			const optimized = optimizeSvgMarkup(markup);
			before += Buffer.byteLength(markup);
			after += Buffer.byteLength(optimized);
			const replacement = svgFromMarkup(optimized);
			if (replacement) formula.parent.children[formula.index] = replacement;
		}

		const relative = path.relative(file.cwd, file.path);
		if (removed > 0) console.log(`${relative}  svg groups  removed ${removed}`);
		if (before !== after) {
			console.log(`${relative}  mathjax svg  ${formatChange(before, after)}`);
		}
		if (removed > 0 || before !== after) file.data.changed = true;
		file.data.svgGroupsRemoved = removed;
	};
}
