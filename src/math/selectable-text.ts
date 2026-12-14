import { visit } from 'unist-util-visit';
import type { Element, Root } from 'hast';

interface MathHtmlFile {
	data: Record<string, unknown>;
}

/**
 * Class on the invisible `<text>` that carries the TeX source.
 * `Math.astro` styles it; the name has to match that rule.
 */
export const MATH_SOURCE_CLASS = 'math-source';

/**
 * Stretch the source across the formula. A CSS font-size in `ex` is huge
 * compared with MathJax's viewBox, so a drag only reached the first few
 * characters. `textLength` lays the whole string across the viewBox instead.
 */
function viewBoxOf(svg: Element): { x: number; y: number; width: number; height: number } | undefined {
	const raw = svg.properties?.viewBox;
	if (typeof raw !== 'string') return;
	const parts = raw.trim().split(/[\s,]+/).map(Number);
	if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return;
	const [x, y, width, height] = parts;
	if (width <= 0 || height <= 0) return;
	return { x, y, width, height };
}

/** One decimal matches MathJax viewBox numbers and avoids binary float tails. */
function formatLength(value: number): string {
	const rounded = Number(value.toFixed(1));
	return Object.is(rounded, -0) ? '0' : String(rounded);
}

function classNames(node: Element): string[] {
	const value = node.properties?.className;
	if (typeof value === 'string') return value.split(/\s+/).filter(Boolean);
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === 'string');
}

/**
 * Put the TeX source in an SVG `<text>` so a selection copies the formula
 * instead of nothing. The element is transparent; see the Math styles.
 * MathJax draws glyphs as paths, which are not selectable text.
 *
 * Same shape as the HTML postprocess plugins: call it to get a transformer.
 * The source is `file.data.tex`, because each formula has its own TeX.
 */
export function selectableMathText() {
	return function selectableMathTextTransformer(tree: Root, file: MathHtmlFile): void {
		const tex = file.data.tex;
		if (typeof tex !== 'string' || tex.length === 0) return;

		visit(tree, 'element', (node) => {
			if (node.tagName !== 'svg') return;
			const present = node.children.some(
				(child) =>
					child.type === 'element' &&
					child.tagName === 'text' &&
					classNames(child).includes(MATH_SOURCE_CLASS),
			);
			if (present) return;
			const box = viewBoxOf(node);
			node.children.push({
				type: 'element',
				tagName: 'text',
				properties: {
					x: box ? formatLength(box.x) : '0',
					// Baseline on the bottom edge, so the em square covers the viewBox.
					y: box ? formatLength(box.y + box.height) : '0',
					...(box
						? {
								textLength: formatLength(box.width),
								lengthAdjust: 'spacingAndGlyphs',
								fontSize: formatLength(box.height),
							}
						: { fontSize: '100ex' }),
					className: [MATH_SOURCE_CLASS],
					ariaHidden: 'true',
				},
				children: [{ type: 'text', value: tex }],
			});
		});
	};
}
