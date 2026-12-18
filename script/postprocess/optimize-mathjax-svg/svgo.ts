import rehypeParse from 'rehype-parse';
import { optimize, type Config } from 'svgo';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import type { Element, Root } from 'hast';

/**
 * One decimal place. MathJax path data is almost all integers, and the few
 * fractional transforms and lengths survive at this precision.
 */
const FLOAT_PRECISION = 1;

const fragmentParser = unified().use(rehypeParse, { fragment: true });

/**
 * Glyph paths sit inside the formula svg, so one SVGO pass shortens them
 * along with the rest of the drawing. Running SVGO on each shared group and
 * then on the svg produced the same markup.
 */
export const mathjaxSvgo: Config = {
	multipass: true,
	floatPrecision: FLOAT_PRECISION,
	plugins: [
		{
			name: 'preset-default',
			params: {
				floatPrecision: FLOAT_PRECISION,
				overrides: {
					// Ids are referenced from later formulas on the same page.
					cleanupIds: false,
					// Scale and the first four matrix values use transformPrecision,
					// which otherwise stays at 5 when only floatPrecision is set.
					convertTransform: {
						floatPrecision: FLOAT_PRECISION,
						transformPrecision: FLOAT_PRECISION,
					},
					removeUnknownsAndDefaults: {
						keepRoleAttr: true,
						keepAriaAttrs: true,
						keepDataAttrs: false,
					},
				},
			},
		},
		{ name: 'cleanupListOfValues', params: { floatPrecision: FLOAT_PRECISION } },
		'removeXlink',
		'removeScripts',
		'removeRasterImages',
		'removeXMLNS',
		{
			name: 'addAttributesToSVGElement',
			params: { attributes: [{ focusable: 'false' }] },
		},
	],
};

/**
 * SVGO rounds attributes, path data, and transforms. Numbers inside a CSS
 * `style` value are left as MathJax wrote them, so those are rounded here.
 */
export function roundStyleValues(markup: string): string {
	return markup.replace(/style="([^"]*)"/g, (_match, style: string) => {
		const rounded = style.replace(/-?\d*\.\d+/g, (number) => {
			const value = Number(Number(number).toFixed(FLOAT_PRECISION));
			return Object.is(value, -0) ? '0' : String(value);
		});
		return `style="${rounded}"`;
	});
}

export function svgFromMarkup(markup: string): Element | undefined {
	const root = fragmentParser.parse(markup) as Root;
	let svg: Element | undefined;
	visit(root, 'element', (node) => {
		if (!svg && node.tagName === 'svg') svg = node;
	});
	return svg;
}

export function optimizeSvgMarkup(markup: string): string {
	return roundStyleValues(optimize(markup, mathjaxSvgo).data);
}
